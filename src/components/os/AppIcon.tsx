import {
  BookOpen, Briefcase, Calculator, ClipboardList, Crown, Database, FileLock2, Globe, KanbanSquare, LayoutDashboard,
  LayoutGrid, MapPin, MessagesSquare, PhoneCall, Radar, Settings, ShieldCheck, UserPlus, Users, Wallet, Wrench,
  type LucideIcon,
} from '@/components/ui/icons';

/** Module key → glyph. One icon per app, shared by the module bar, app launcher and pinned rows. */
const APP_ICONS: Record<string, LucideIcon> = {
  apps: LayoutGrid,
  place: Crown,
  corner: ShieldCheck,
  command: Radar,
  'command-center': Radar,
  dashboard: LayoutDashboard,
  master: Database,
  'master-log': Database,
  pipeline: KanbanSquare,
  coordinator: ClipboardList,
  crm: UserPlus,
  desk: Calculator,
  'mortgage-desk': Calculator,
  calculators: Calculator,
  sales: Briefcase,
  vault: FileLock2,
  accounts: Wallet,
  compliance: ShieldCheck,
  website: Globe,
  'website-studio': Globe,
  employees: Users,
  inside: MessagesSquare,
  'sip-calls': PhoneCall,
  gps: MapPin,
  'field-gps': MapPin,
  ai: BookOpen,
  utilities: Wrench,
  settings: Settings,
};

export function AppIcon({ name, size = 18, className = '' }: { name: string; size?: number; className?: string }) {
  const Glyph = APP_ICONS[name] ?? LayoutGrid;
  return <Glyph size={size} className={`shrink-0 ${className}`} />;
}
