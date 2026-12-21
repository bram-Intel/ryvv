import type { FastifyReply, FastifyRequest } from "fastify";
import type { UserRole } from "@ryvv/shared";
import type { AccessTokenClaims, JwtService } from "./jwt.js";

declare module "fastify" {
  interface FastifyRequest {
    authUser?: AccessTokenClaims;
  }
}

export function createAuthGuards(jwtService: JwtService) {
  const requireAuth = async (request: FastifyRequest, reply: FastifyReply) => {
    const header = request.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      return reply.code(401).send({
        error: { code: "UNAUTHORIZED", message: "Missing Bearer authorization token." }
      });
    }

    const token = header.slice("Bearer ".length).trim();
    try {
      request.authUser = await jwtService.verifyAccessToken(token);
    } catch {
      return reply.code(401).send({
        error: { code: "INVALID_TOKEN", message: "Access token is invalid or expired." }
      });
    }
  };

  const requireRoles = (...allowedRoles: UserRole[]) => {
    const roleSet = new Set<UserRole>(allowedRoles);
    return async (request: FastifyRequest, reply: FastifyReply) => {
      await requireAuth(request, reply);
      if (reply.sent) return;

      if (!request.authUser || !roleSet.has(request.authUser.role)) {
        return reply.code(403).send({
          error: {
            code: "FORBIDDEN",
            message: "You do not have permission to perform this action."
          }
        });
      }
    };
  };

  return { requireAuth, requireRoles };
}
