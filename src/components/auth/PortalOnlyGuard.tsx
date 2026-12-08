import React, { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import {
  useAuthStore,
  isCommiteAdminOrAbove,
  isCommiteSuperAdmin,
} from '@/stores/useAuthStore';
import { verifyExistingPortalSession } from '@/services/ssoService';
import { extractSsoTokenFromLocation } from '@/lib/portalClient';
import { SsoLoadingScreen } from '@/components/common/SsoLoadingScreen';

interface PortalOnlyGuardProps {
  children: React.ReactNode;
  requireAdmin?: boolean;
  requireSuperAdmin?: boolean;
}

/**
 * Strict Portal-Only Entry Guard:
 * - Blocks ALL direct URL access without a verified Portal SSO handshake session.
 * - If `?sso_token=...` is present on any route, forwards immediately to `/sso-callback`.
 * - Never displays a standalone login form; redirects unauthorized visitors to `/portal-required`.
 */
export function PortalOnlyGuard({
  children,
  requireAdmin = false,
  requireSuperAdmin = false,
}: PortalOnlyGuardProps) {
  const location = useLocation();
  const hydrated = useAuthStore((s) => s.hydrated);
  const ssoVerified = useAuthStore((s) => s.ssoVerified);
  const user = useAuthStore((s) => s.user);
  const appPermission = useAuthStore((s) => s.appPermission);

  const incomingToken = extractSsoTokenFromLocation(
    typeof window !== 'undefined' ? window.location.search : location.search,
    typeof window !== 'undefined' ? window.location.hash : location.hash
  );

  useEffect(() => {
    if (!hydrated && !incomingToken) {
      void verifyExistingPortalSession();
    }
  }, [hydrated, incomingToken]);

  if (incomingToken) {
    return <Navigate to={`/sso-callback?sso_token=${encodeURIComponent(incomingToken)}`} replace />;
  }

  if (!hydrated) {
    return <SsoLoadingScreen subtitle="กำลังตรวจสอบเซสชัน Portal SSO-VR..." />;
  }

  if (!ssoVerified || !user) {
    return <Navigate to="/portal-required" replace />;
  }

  if (requireSuperAdmin && !isCommiteSuperAdmin(user, appPermission)) {
    return <Navigate to="/dashboard" replace />;
  }

  if (requireAdmin && !isCommiteAdminOrAbove(user, appPermission)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}
