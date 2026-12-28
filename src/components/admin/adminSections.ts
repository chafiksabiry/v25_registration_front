import { Building2, Clock, Hash, Gift, Inbox, LayoutDashboard, Phone, PhoneCall, ShieldCheck, UserRoundCheck, Sparkles, Star, Target, Users, Wallet, type LucideIcon } from 'lucide-react';

export type AdminSection = {
  to: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  end?: boolean;
};

export type AdminNavGroup = {
  label: string;
  items: AdminSection[];
};

export const ADMIN_SECTIONS: AdminSection[] = [
  {
    to: '/admin',
    label: 'Tableau de bord',
    shortLabel: 'Dashboard',
    icon: LayoutDashboard,
    end: true,
  },
  {
    to: '/admin/users',
    label: 'Utilisateurs',
    shortLabel: 'Users',
    icon: Users,
  },
  {
    to: '/admin/satisfaction',
    label: 'Avis onboarding',
    shortLabel: 'Avis',
    icon: Star,
  },
  {
    to: '/admin/inbox',
    label: 'Inbox support',
    shortLabel: 'Inbox',
    icon: Inbox,
  },
  {
    to: '/admin/identity',
    label: 'Identité',
    shortLabel: 'Identité',
    icon: ShieldCheck,
  },
  {
    to: '/admin/wallet',
    label: 'Wallet',
    shortLabel: 'Wallet',
    icon: Wallet,
  },
  {
    to: '/admin/ai-tokens',
    label: 'Tokens AI',
    shortLabel: 'AI',
    icon: Sparkles,
  },
  {
    to: '/admin/objectives',
    label: 'Objectifs HARX',
    shortLabel: 'Objectifs',
    icon: Target,
  },
  {
    to: '/admin/launch-offer',
    label: 'Mois offert',
    shortLabel: 'Mois offert',
    icon: Gift,
  },
  {
    to: '/admin/relances',
    label: 'Inscriptions à finir',
    shortLabel: 'Relances',
    icon: UserRoundCheck,
  },
  {
    to: '/admin/calls',
    label: 'Journal des appels',
    shortLabel: 'Appels',
    icon: PhoneCall,
  },
  {
    to: '/admin/numbers',
    label: 'Contrôle des numéros',
    shortLabel: 'Numéros',
    icon: Hash,
  },
  {
    to: '/admin/pricing/minutes',
    label: 'Offres minutes',
    shortLabel: 'Minutes',
    icon: Clock,
  },
  {
    to: '/admin/pricing/phone-line',
    label: 'Lignes téléphone',
    shortLabel: 'Phone',
    icon: Phone,
  },
  {
    to: '/admin/plans/company',
    label: 'Plans company',
    shortLabel: 'Company',
    icon: Building2,
  },
  {
    to: '/admin/plans/rep',
    label: 'Plans REPs',
    shortLabel: 'REPs',
    icon: Users,
  },
];

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    label: 'Plateforme',
    items: ADMIN_SECTIONS.slice(0, 8),
  },
  {
    label: 'Opérations',
    items: ADMIN_SECTIONS.filter((s) => ['/admin/launch-offer', '/admin/relances', '/admin/calls', '/admin/numbers'].includes(s.to)),
  },
  {
    label: 'Tarification',
    items: ADMIN_SECTIONS.filter((s) => /^\/admin\/(pricing|plans)\//.test(s.to)),
  },
];

export function findAdminSection(pathname: string) {
  const exact = ADMIN_SECTIONS.find((section) =>
    section.end ? pathname === section.to || pathname === `${section.to}/` : pathname.startsWith(section.to),
  );
  return exact || ADMIN_SECTIONS[0];
}

export function resolveAdminTabTitle(pathname: string) {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (/^\/admin\/users\/[^/]+$/.test(path)) {
    return 'Fiche utilisateur';
  }
  return findAdminSection(path).label;
}

export function buildAdminPageTitle(sectionLabel: string): string {
  return `HARX — Admin · ${sectionLabel}`;
}
