import type { CanActivate, ExecutionContext } from '@nestjs/common';

// Impersonation replaces req.user in the retained auth middleware. A selected
// identity cannot establish the actor for private reads or audited actions.
export const directSession = {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    return !request.cookies?.impersonate && !request.headers?.impersonate;
  },
} satisfies CanActivate;
