import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Request } from 'express';
import { Repository } from 'typeorm';
import { User } from './entities';
import { UserRole, UserStatus } from './enums';
import { forbidden, unauthorized } from './api-error';
import { verifyPassword } from './crypto';

export interface AuthUser {
  id: string;
  memberCode: string;
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  sponsorId: string | null;
  referralCode: string;
}

export interface JwtPayload {
  sub: string;
  role: UserRole;
  type: 'access';
}

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = 'roles';
export const Roles = (...roles: UserRole[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    const request = ctx.switchToHttp().getRequest<AuthedRequest>();
    if (!request.user) {
      throw unauthorized('UNAUTHENTICATED', 'Authentication required');
    }
    return request.user;
  },
);

export const ReqMeta = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): RequestMeta => {
    const request = ctx.switchToHttp().getRequest<AuthedRequest>();
    return {
      ip: request.ip ?? null,
      userAgent: request.headers['user-agent']?.toString().slice(0, 255) ?? null,
    };
  },
);

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly reflector: Reflector,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const header = request.headers.authorization ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw unauthorized('MISSING_TOKEN', 'Authorization bearer token is required');
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token);
    } catch {
      throw unauthorized('INVALID_TOKEN', 'Token is invalid or expired');
    }
    if (payload.type !== 'access') {
      throw unauthorized('INVALID_TOKEN', 'Token type is not an access token');
    }

    const user = await this.users.findOne({ where: { id: payload.sub } });
    if (!user) throw unauthorized('USER_NOT_FOUND', 'Account no longer exists');
    if (user.status === UserStatus.BLOCKED || user.status === UserStatus.SUSPENDED) {
      throw forbidden('ACCOUNT_RESTRICTED', `Account is ${user.status.toLowerCase()}`);
    }

    request.user = {
      id: user.id,
      memberCode: user.memberCode,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      status: user.status,
      sponsorId: user.sponsorId,
      referralCode: user.referralCode,
    };
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    if (!request.user) throw new UnauthorizedException('Authentication required');
    if (!required.includes(request.user.role)) {
      throw forbidden('FORBIDDEN', 'You do not have permission to perform this action');
    }
    return true;
  }
}

/** Helper used by tests and services: validate a password against a hash column. */
export async function passwordMatches(plain: string, hash: string): Promise<boolean> {
  return verifyPassword(plain, hash);
}
