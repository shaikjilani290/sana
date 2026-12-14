import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import {
  MatrixNode,
  MatrixPlacementLog,
  MatrixRoot,
  PlanMembership,
  PlanVersion,
  User,
} from '../common/entities';
import { MembershipStatus, PlacementStrategy, UserStatus } from '../common/enums';
import { ApiError, badRequest, notFound } from '../common/api-error';
import { forbidden } from '../common/api-error';

export interface PlacedNode {
  node: MatrixNode;
  strategy: PlacementStrategy;
  sponsorMembershipId: string | null;
}

export interface TreeNodeDto {
  id: string;
  parentId: string | null;
  position: number;
  depth: number;
  isSystemRoot: boolean;
  member: {
    id: string;
    memberCode: string;
    fullName: string;
    status: UserStatus;
    isDirectReferral: boolean;
  } | null;
  childCount: number;
  descendantCount: number;
  filledPositions: number[];
  freePositions: number[];
}

@Injectable()
export class MatrixService {
  constructor(
    @InjectRepository(PlanVersion) private readonly versions: Repository<PlanVersion>,
    @InjectRepository(MatrixNode) private readonly nodes: Repository<MatrixNode>,
    @InjectRepository(MatrixRoot) private readonly roots: Repository<MatrixRoot>,
    @InjectRepository(PlanMembership) private readonly memberships: Repository<PlanMembership>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  /** Every plan version has exactly one non-earning virtual root node. */
  async createRootForVersion(manager: EntityManager, version: PlanVersion): Promise<MatrixNode> {
    const existing = await manager.findOne(MatrixRoot, { where: { planVersionId: version.id } });
    if (existing) {
      const node = await manager.findOne(MatrixNode, { where: { id: existing.rootNodeId } });
      if (node) return node;
    }
    const root = manager.create(MatrixNode, {
      planVersionId: version.id,
      membershipId: null,
      userId: null,
      parentId: null,
      position: 0,
      depth: 0,
      isSystemRoot: true,
      placedAt: new Date(),
    });
    await manager.save(root);
    await manager.save(
      manager.create(MatrixRoot, { planVersionId: version.id, rootNodeId: root.id }),
    );
    return root;
  }

  async getRoot(versionId: string): Promise<MatrixNode> {
    const root = await this.roots.findOne({ where: { planVersionId: versionId } });
    if (!root) throw notFound('MATRIX_ROOT_MISSING', 'Matrix root is not initialised for this plan version');
    const node = await this.nodes.findOne({ where: { id: root.rootNodeId } });
    if (!node) throw notFound('MATRIX_ROOT_MISSING', 'Matrix root node is missing');
    return node;
  }

  async findNodeForUser(versionId: string, userId: string): Promise<MatrixNode | null> {
    return this.nodes.findOne({ where: { planVersionId: versionId, userId } });
  }

  /**
   * Deterministic breadth-first placement.
   *
   * Serialised per plan version by locking the plan_versions row, so two
   * concurrent activations can never reserve the same slot.
   *
   * Members without a sponsor (`sponsorUserId = null`, or a sponsor without an
   * active membership in this plan version) start from the plan version's
   * virtual system root; the same breadth-first search then honours the
   * configured matrix width and height. No referral relationship is created
   * here — placement never generates referral or level income.
   */
  async placeMembership(
    manager: EntityManager,
    params: {
      planVersionId: string;
      membershipId: string;
      userId: string;
      sponsorUserId?: string | null;
      actorUserId?: string | null;
    },
  ): Promise<PlacedNode> {
    // Serialise placement for this plan version.
    const locked = await manager.query<{ id: string }[]>(
      'SELECT id FROM plan_versions WHERE id = ? FOR UPDATE',
      [params.planVersionId],
    );
    if (locked.length === 0) throw notFound('PLAN_VERSION_NOT_FOUND', 'Plan version does not exist');

    const version = await manager.findOne(PlanVersion, { where: { id: params.planVersionId } });
    if (!version) throw notFound('PLAN_VERSION_NOT_FOUND', 'Plan version does not exist');
    if (version.status === 'ARCHIVED') {
      throw badRequest('PLAN_VERSION_ARCHIVED', 'This plan version is closed for new placements');
    }

    const root = await this.createRootForVersion(manager, version);

    let sponsorNode: MatrixNode | null = null;
    let sponsorMembershipId: string | null = null;
    if (params.sponsorUserId) {
      const sponsorMembership = await manager.findOne(PlanMembership, {
        where: { userId: params.sponsorUserId, planVersionId: version.id },
      });
      if (sponsorMembership && sponsorMembership.status === MembershipStatus.ACTIVE) {
        sponsorMembershipId = sponsorMembership.id;
        sponsorNode = await manager.findOne(MatrixNode, {
          where: { membershipId: sponsorMembership.id },
        });
      }
    }

    let slot: { parent: MatrixNode; position: number } | null = null;
    let strategy = PlacementStrategy.SPONSOR_SUBTREE;

    if (sponsorNode) {
      slot = await this.findNearestSlot(manager, version, sponsorNode);
    }
    if (!slot) {
      strategy = PlacementStrategy.SYSTEM_ROOT;
      slot = await this.findNearestSlot(manager, version, root);
    }
    if (!slot) {
      throw new ApiError(409, 'MATRIX_FULL', 'The matrix for this plan version is completely full');
    }

    const depth = slot.parent.depth + 1;
    if (depth > version.height) {
      throw new ApiError(409, 'MATRIX_HEIGHT_EXCEEDED', 'Placement would exceed the matrix height');
    }

    const node = manager.create(MatrixNode, {
      planVersionId: version.id,
      membershipId: params.membershipId,
      userId: params.userId,
      parentId: slot.parent.id,
      position: slot.position,
      depth,
      isSystemRoot: false,
      placedAt: new Date(),
    });
    await manager.save(node);

    await manager.save(
      manager.create(MatrixPlacementLog, {
        planVersionId: version.id,
        membershipId: params.membershipId,
        nodeId: node.id,
        parentNodeId: slot.parent.id,
        position: slot.position,
        depth,
        strategy,
        sponsorMembershipId,
        performedByUserId: params.actorUserId ?? null,
        note: sponsorNode ? 'Placed inside sponsor placement subtree' : 'Placed from system root',
      }),
    );

    await manager.increment(PlanVersion, { id: version.id }, 'activatedMemberCount', 1);

    return { node, strategy, sponsorMembershipId };
  }

  /**
   * Breadth-first search for the nearest free child slot, left to right.
   * Never exceeds the configured width or height.
   */
  private async findNearestSlot(
    manager: EntityManager,
    version: PlanVersion,
    start: MatrixNode,
  ): Promise<{ parent: MatrixNode; position: number } | null> {
    const queue: MatrixNode[] = [start];
    const visited = new Set<string>();

    while (queue.length > 0) {
      const node = queue.shift()!;
      if (visited.has(node.id)) continue;
      visited.add(node.id);
      if (node.depth >= version.height) continue;

      const children = await manager
        .createQueryBuilder(MatrixNode, 'n')
        .where('n.planVersionId = :versionId', { versionId: version.id })
        .andWhere('n.parentId = :parentId', { parentId: node.id })
        .orderBy('n.position', 'ASC')
        .getMany();

      const usedPositions = new Set(children.map((child) => child.position));
      for (let position = 1; position <= version.width; position++) {
        if (!usedPositions.has(position)) {
          return { parent: node, position };
        }
      }

      for (const child of children) {
        if (child.depth < version.height) queue.push(child);
      }
    }
    return null;
  }

  async getVersionOrFail(versionId: string): Promise<PlanVersion> {
    const version = await this.versions.findOne({ where: { id: versionId } });
    if (!version) throw notFound('PLAN_VERSION_NOT_FOUND', 'Plan version does not exist');
    return version;
  }

  /** Loads a bounded slice of the tree (levels deep), never the whole matrix. */
  async fetchSubtree(
    versionId: string,
    rootNodeId: string | null,
    levels: number,
    viewerId: string,
  ): Promise<{ version: PlanVersion; nodes: TreeNodeDto[]; rootNodeId: string; truncated: boolean }> {
    const version = await this.getVersionOrFail(versionId);
    const root = rootNodeId
      ? await this.nodes.findOne({ where: { id: rootNodeId, planVersionId: versionId } })
      : await this.getRoot(versionId);
    if (!root) throw notFound('MATRIX_NODE_NOT_FOUND', 'Matrix node does not exist in this plan version');

    const depthBudget = Math.max(1, Math.min(levels, version.height));

    const collected: MatrixNode[] = [root];
    let frontier: string[] = [root.id];
    for (let i = 1; i <= depthBudget && frontier.length > 0; i++) {
      const children = await this.nodes
        .createQueryBuilder('n')
        .where('n.planVersionId = :versionId', { versionId })
        .andWhere('n.parentId IN (:...frontier)', { frontier })
        .orderBy('n.depth', 'ASC')
        .addOrderBy('n.position', 'ASC')
        .getMany();
      if (children.length === 0) break;
      collected.push(...children);
      frontier = children.map((c) => c.id);
    }

    const nodeIds = collected.map((n) => n.id);
    const userIds = collected.map((n) => n.userId).filter((id): id is string => Boolean(id));
    const memberRows = userIds.length
      ? await this.users.find({ where: userIds.map((id) => ({ id })) })
      : [];
    const memberMap = new Map(memberRows.map((m) => [m.id, m]));

    const childCountRows = await this.nodes
      .createQueryBuilder('n')
      .select('n.parentId', 'parentId')
      .addSelect('COUNT(*)', 'count')
      .where('n.planVersionId = :versionId', { versionId })
      .andWhere('n.parentId IN (:...nodeIds)', { nodeIds })
      .groupBy('n.parentId')
      .getRawMany<{ parentId: string; count: string }>();
    const childCounts = new Map(childCountRows.map((r) => [r.parentId, Number(r.count)]));

    const filledRows = await this.nodes
      .createQueryBuilder('n')
      .select('n.parentId', 'parentId')
      .addSelect('n.position', 'position')
      .where('n.planVersionId = :versionId', { versionId })
      .andWhere('n.parentId IN (:...nodeIds)', { nodeIds })
      .getRawMany<{ parentId: string; position: number }>();
    const filledByParent = new Map<string, number[]>();
    for (const row of filledRows) {
      const list = filledByParent.get(row.parentId) ?? [];
      list.push(Number(row.position));
      filledByParent.set(row.parentId, list);
    }

    const descendantCounts = await this.descendantCounts(versionId, nodeIds);

    const viewer = await this.users.findOne({ where: { id: viewerId } });
    const directReferrals = new Set<string>();
    if (viewer) {
      const direct = await this.users.find({ where: { sponsorId: viewer.id } });
      direct.forEach((d) => directReferrals.add(d.id));
    }

    const nodes: TreeNodeDto[] = collected.map((node) => {
      const member = node.userId ? memberMap.get(node.userId) : null;
      const filled = filledByParent.get(node.id) ?? [];
      const free: number[] = [];
      if (!node.isSystemRoot && node.depth >= version.height) {
        // Leaf level: no children allowed.
      } else {
        for (let position = 1; position <= version.width; position++) {
          if (!filled.includes(position)) free.push(position);
        }
      }
      return {
        id: node.id,
        parentId: node.parentId,
        position: node.position,
        depth: node.depth,
        isSystemRoot: Boolean(node.isSystemRoot),
        member: member
          ? {
              id: member.id,
              memberCode: member.memberCode,
              fullName: member.fullName,
              status: member.status,
              isDirectReferral: directReferrals.has(member.id),
            }
          : null,
        childCount: childCounts.get(node.id) ?? 0,
        descendantCount: descendantCounts.get(node.id) ?? 0,
        filledPositions: filled.sort((a, b) => a - b),
        freePositions: free,
      };
    });

    const truncated = collected.some(
      (node) => node.depth === root.depth + depthBudget && (childCounts.get(node.id) ?? 0) > 0,
    );

    return { version, nodes, rootNodeId: root.id, truncated };
  }

  private async descendantCounts(versionId: string, nodeIds: string[]): Promise<Map<string, number>> {
    if (nodeIds.length === 0) return new Map();
    const placeholders = nodeIds.map(() => '?').join(',');
    const rows = await this.nodes.query(
      `WITH RECURSIVE d AS (
         SELECT id, id AS top_id, depth FROM matrix_nodes WHERE id IN (${placeholders})
         UNION ALL
         SELECT c.id, d.top_id, c.depth FROM matrix_nodes c
         INNER JOIN d ON c.parent_id = d.id
         WHERE c.plan_version_id = ? AND c.is_system_root = 0 AND d.depth < 25
       )
       SELECT top_id AS topId, COUNT(*) - 1 AS descendants FROM d GROUP BY top_id`,
      [...nodeIds, versionId],
    );
    const map = new Map<string, number>();
    for (const row of rows as { topId: string; descendants: number | string }[]) {
      map.set(String(row.topId), Number(row.descendants));
    }
    return map;
  }

  async assertNodeWithinSubtree(versionId: string, ancestorId: string, candidateId: string): Promise<void> {
    if (ancestorId === candidateId) return;
    const rows = await this.nodes.query(
      `WITH RECURSIVE d AS (
         SELECT id, parent_id, depth FROM matrix_nodes WHERE id = ?
         UNION ALL
         SELECT c.id, c.parent_id, c.depth FROM matrix_nodes c
         INNER JOIN d ON c.id = d.parent_id
         WHERE d.depth < 25
       )
       SELECT id FROM d WHERE id = ? LIMIT 1`,
      [candidateId, ancestorId],
    );
    if ((rows as unknown[]).length === 0) {
      throw forbidden('MATRIX_ACCESS_DENIED', 'You can only view your own matrix subtree');
    }
  }

  async myTree(userId: string, versionId: string, levels: number) {
    const node = await this.findNodeForUser(versionId, userId);
    if (!node) {
      throw notFound('MATRIX_POSITION_NOT_FOUND', 'You do not have a matrix position in this plan version');
    }
    const subtree = await this.fetchSubtree(versionId, node.id, levels, userId);
    return { ...subtree, myNodeId: node.id };
  }

  async nodeChildren(nodeId: string, levels: number, viewerId: string, viewerRole: string) {
    const node = await this.nodes.findOne({ where: { id: nodeId } });
    if (!node) throw notFound('MATRIX_NODE_NOT_FOUND', 'Matrix node does not exist');
    if (viewerRole !== 'SUPER_ADMIN') {
      const myNode = await this.findNodeForUser(node.planVersionId, viewerId);
      if (!myNode) throw forbidden('MATRIX_ACCESS_DENIED', 'You do not have a position in this plan version');
      await this.assertNodeWithinSubtree(node.planVersionId, myNode.id, nodeId);
    }
    const subtree = await this.fetchSubtree(node.planVersionId, nodeId, levels, viewerId);
    return { ...subtree, parentId: node.parentId };
  }

  async stats(versionId: string) {
    const version = await this.getVersionOrFail(versionId);
    const rows = await this.nodes
      .createQueryBuilder('n')
      .select('n.depth', 'depth')
      .addSelect('COUNT(*)', 'count')
      .where('n.planVersionId = :versionId', { versionId })
      .andWhere('n.isSystemRoot = 0')
      .groupBy('n.depth')
      .orderBy('n.depth', 'ASC')
      .getRawMany<{ depth: number; count: string }>();
    const total = rows.reduce((sum, row) => sum + Number(row.count), 0);
    const capacity = BigInt(1);
    void capacity;
    return {
      planVersionId: versionId,
      width: version.width,
      height: version.height,
      totalMembers: total,
      maxDepth: rows.length ? Math.max(...rows.map((r) => Number(r.depth))) : 0,
      byDepth: rows.map((row) => ({ depth: Number(row.depth), count: Number(row.count) })),
    };
  }
}
