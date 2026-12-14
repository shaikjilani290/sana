import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MatrixService } from './matrix.service';
import { AuthUser, CurrentUser, Roles } from '../common/auth-context';
import { UserRole } from '../common/enums';

@ApiTags('Matrix')
@ApiBearerAuth()
@Controller('matrix')
export class MatrixController {
  constructor(private readonly matrix: MatrixService) {}

  @Get('plans/:versionId/tree')
  @ApiOperation({ summary: 'Load a bounded slice of a plan version tree (admin) or own subtree (member)' })
  async tree(
    @Param('versionId') versionId: string,
    @Query('levels', new ParseIntPipe({ optional: true })) levels: number | undefined,
    @Query('rootNodeId') rootNodeId: string | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    const depth = Math.min(Math.max(levels ?? 3, 1), 6);
    if (user.role === UserRole.SUPER_ADMIN) {
      return this.matrix.fetchSubtree(versionId, rootNodeId ?? null, depth, user.id);
    }
    return this.matrix.myTree(user.id, versionId, depth);
  }

  @Get('my-tree/:versionId')
  myTree(
    @Param('versionId') versionId: string,
    @Query('levels', new ParseIntPipe({ optional: true })) levels: number | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.matrix.myTree(user.id, versionId, Math.min(Math.max(levels ?? 3, 1), 6));
  }

  @Get('nodes/:nodeId/children')
  children(
    @Param('nodeId') nodeId: string,
    @Query('levels', new ParseIntPipe({ optional: true })) levels: number | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.matrix.nodeChildren(
      nodeId,
      Math.min(Math.max(levels ?? 2, 1), 5),
      user.id,
      user.role,
    );
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get('stats/:versionId')
  stats(@Param('versionId') versionId: string) {
    return this.matrix.stats(versionId);
  }
}
