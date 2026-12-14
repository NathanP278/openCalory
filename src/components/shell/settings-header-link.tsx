"use client";

export interface SettingsHeaderLinkProps {
  className?: string;
}

/**
 * Retained as a no-op export for backwards compatibility; mobile AppShell header
 * now renders the unified Settings trigger across all primary routes.
 */
export function SettingsHeaderLink({ className: _className }: SettingsHeaderLinkProps) {
  void _className;
  return null;
}
