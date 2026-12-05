/**
 * Betterway icon set — Phosphor glyphs behind the icon names the codebase already uses.
 * One place to swap or restyle iconography; call sites keep `size` / `className` / `strokeWidth`.
 * Uses the context-free `/ssr` entry so icons render identically in server and client components.
 */
import { forwardRef, type ComponentType, type ForwardRefExoticComponent, type RefAttributes, type SVGProps } from 'react';
import * as P from '@phosphor-icons/react/ssr';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'ref' | 'color'> {
  size?: number | string;
  color?: string;
  /** Lucide-compatible: >= 2.25 renders the bold weight, otherwise regular. */
  strokeWidth?: number | string;
  absoluteStrokeWidth?: boolean;
}

export type LucideIcon = ForwardRefExoticComponent<IconProps & RefAttributes<SVGSVGElement>>;

type PhosphorGlyph = ComponentType<Record<string, unknown>>;

function wrap(Glyph: PhosphorGlyph, displayName: string, fixedClass = ''): LucideIcon {
  const Icon = forwardRef<SVGSVGElement, IconProps>(function Icon(
    { size = 18, strokeWidth, absoluteStrokeWidth: _abs, className, ...rest },
    ref,
  ) {
    const weight = Number(strokeWidth) >= 2.25 ? 'bold' : 'regular';
    const cls = [fixedClass, className].filter(Boolean).join(' ') || undefined;
    return <Glyph ref={ref} size={size} weight={weight} className={cls} aria-hidden={rest['aria-label'] ? undefined : true} {...rest} />;
  });
  Icon.displayName = displayName;
  return Icon as unknown as LucideIcon;
}

const g = (glyph: unknown, name: string) => wrap(glyph as PhosphorGlyph, name);

export const Activity = g(P.Pulse, 'Activity');
export const AlertOctagon = g(P.WarningOctagon, 'AlertOctagon');
export const AlertTriangle = g(P.Warning, 'AlertTriangle');
export const ArrowDown = g(P.ArrowDown, 'ArrowDown');
export const ArrowLeft = g(P.ArrowLeft, 'ArrowLeft');
export const ArrowRight = g(P.ArrowRight, 'ArrowRight');
export const ArrowUp = g(P.ArrowUp, 'ArrowUp');
export const ArrowUpRight = g(P.ArrowUpRight, 'ArrowUpRight');
export const Award = g(P.Medal, 'Award');
export const BadgeCheck = g(P.SealCheck, 'BadgeCheck');
export const Banknote = g(P.Money, 'Banknote');
export const Bell = g(P.Bell, 'Bell');
export const BellOff = g(P.BellSlash, 'BellOff');
export const BellRing = g(P.BellRinging, 'BellRing');
export const BookOpen = g(P.BookOpen, 'BookOpen');
export const Briefcase = g(P.Briefcase, 'Briefcase');
export const Building2 = g(P.Buildings, 'Building2');
export const Calculator = g(P.Calculator, 'Calculator');
export const Calendar = g(P.Calendar, 'Calendar');
export const CalendarCheck = g(P.CalendarCheck, 'CalendarCheck');
export const CalendarClock = g(P.CalendarDots, 'CalendarClock');
export const Camera = g(P.Camera, 'Camera');
export const Check = g(P.Check, 'Check');
export const CheckCheck = g(P.Checks, 'CheckCheck');
export const CheckCircle2 = g(P.CheckCircle, 'CheckCircle2');
export const CheckSquare = g(P.CheckSquare, 'CheckSquare');
export const Circle = g(P.Circle, 'Circle');
export const CircleDot = g(P.RadioButton, 'CircleDot');
export const ClipboardCheck = g(P.ClipboardText, 'ClipboardCheck');
export const ClipboardList = g(P.ClipboardText, 'ClipboardList');
export const Clock = g(P.Clock, 'Clock');
export const Contact = g(P.AddressBook, 'Contact');
export const Copy = g(P.Copy, 'Copy');
export const CreditCard = g(P.CreditCard, 'CreditCard');
export const Crown = g(P.Crown, 'Crown');
export const Database = g(P.Database, 'Database');
export const DatabaseBackup = g(P.HardDrives, 'DatabaseBackup');
export const Delete = g(P.Backspace, 'Delete');
export const DollarSign = g(P.CurrencyDollar, 'DollarSign');
export const Download = g(P.DownloadSimple, 'Download');
export const Edit3 = g(P.PencilSimple, 'Edit3');
export const ExternalLink = g(P.ArrowSquareOut, 'ExternalLink');
export const Eye = g(P.Eye, 'Eye');
export const EyeOff = g(P.EyeSlash, 'EyeOff');
export const FileBadge2 = g(P.Certificate, 'FileBadge2');
export const FileCheck2 = g(P.FileArrowUp, 'FileCheck2');
export const FileCode2 = g(P.FileCode, 'FileCode2');
export const FileLock2 = g(P.FileLock, 'FileLock2');
export const FileSignature = g(P.Signature, 'FileSignature');
export const FileSpreadsheet = g(P.FileXls, 'FileSpreadsheet');
export const FileText = g(P.FileText, 'FileText');
export const Flag = g(P.Flag, 'Flag');
export const Flame = g(P.Fire, 'Flame');
export const Gavel = g(P.Gavel, 'Gavel');
export const Globe = g(P.Globe, 'Globe');
export const Grid3X3 = g(P.GridNine, 'Grid3X3');
export const GripHorizontal = g(P.DotsSix, 'GripHorizontal');
export const GripVertical = g(P.DotsSixVertical, 'GripVertical');
export const HandCoins = g(P.HandCoins, 'HandCoins');
export const Handshake = g(P.Handshake, 'Handshake');
export const Hash = g(P.Hash, 'Hash');
export const History = g(P.ClockCounterClockwise, 'History');
export const Home = g(P.House, 'Home');
export const Image = g(P.Image, 'Image');
export const Info = g(P.Info, 'Info');
export const KanbanSquare = g(P.Kanban, 'KanbanSquare');
export const Landmark = g(P.Bank, 'Landmark');
export const Languages = g(P.Translate, 'Languages');
export const LayoutDashboard = g(P.ChartLineUp, 'LayoutDashboard');
export const ChevronDown = g(P.CaretDown, 'ChevronDown');
export const ChevronLeft = g(P.CaretLeft, 'ChevronLeft');
export const ChevronRight = g(P.CaretRight, 'ChevronRight');
export const Menu = g(P.List, 'Menu');
export const PanelLeft = g(P.SidebarSimple, 'PanelLeft');
export const UserRound = g(P.UserCircle, 'UserRound');
export const Sparkles = g(P.Sparkle, 'Sparkles');
export const LayoutGrid = g(P.SquaresFour, 'LayoutGrid');
export const ListChecks = g(P.ListChecks, 'ListChecks');
export const Loader2 = g(P.CircleNotch, 'Loader2');
export const Lock = g(P.Lock, 'Lock');
export const LogIn = g(P.SignIn, 'LogIn');
export const LogOut = g(P.SignOut, 'LogOut');
export const Mail = g(P.Envelope, 'Mail');
export const MapPin = g(P.MapPin, 'MapPin');
export const Megaphone = g(P.Megaphone, 'Megaphone');
export const MessageCircle = g(P.ChatCircle, 'MessageCircle');
export const MessageSquare = g(P.ChatCenteredText, 'MessageSquare');
export const MessageSquarePlus = g(P.ChatTeardropText, 'MessageSquarePlus');
export const MessagesSquare = g(P.Chats, 'MessagesSquare');
export const Mic = g(P.Microphone, 'Mic');
export const MicOff = g(P.MicrophoneSlash, 'MicOff');
export const Moon = g(P.Moon, 'Moon');
export const Navigation = g(P.NavigationArrow, 'Navigation');
export const Palette = g(P.Palette, 'Palette');
export const Paperclip = g(P.Paperclip, 'Paperclip');
export const Pause = g(P.Pause, 'Pause');
export const Percent = g(P.Percent, 'Percent');
export const Phone = g(P.Phone, 'Phone');
export const PhoneCall = g(P.PhoneCall, 'PhoneCall');
export const PhoneForwarded = g(P.PhoneTransfer, 'PhoneForwarded');
export const PhoneIncoming = g(P.PhoneIncoming, 'PhoneIncoming');
export const PhoneMissed = g(P.PhoneX, 'PhoneMissed');
export const PhoneOff = g(P.PhoneDisconnect, 'PhoneOff');
export const PhoneOutgoing = g(P.PhoneOutgoing, 'PhoneOutgoing');
export const PiggyBank = g(P.PiggyBank, 'PiggyBank');
export const Pin = g(P.PushPin, 'Pin');
export const PinOff = g(P.PushPinSlash, 'PinOff');
export const Plane = g(P.Airplane, 'Plane');
export const Play = g(P.Play, 'Play');
export const Plus = g(P.Plus, 'Plus');
export const Printer = g(P.Printer, 'Printer');
export const QrCode = g(P.QrCode, 'QrCode');
export const Radar = g(P.Crosshair, 'Radar');
export const Radio = g(P.Broadcast, 'Radio');
export const Receipt = g(P.Receipt, 'Receipt');
export const RefreshCw = g(P.ArrowsClockwise, 'RefreshCw');
export const Reply = g(P.ArrowBendUpLeft, 'Reply');
export const RotateCcw = g(P.ArrowCounterClockwise, 'RotateCcw');
export const Route = g(P.Path, 'Route');
export const Save = g(P.FloppyDisk, 'Save');
export const Scale = g(P.Scales, 'Scale');
export const ScanText = g(P.Scan, 'ScanText');
export const Search = g(P.MagnifyingGlass, 'Search');
export const Send = g(P.PaperPlaneTilt, 'Send');
export const Settings = g(P.Gear, 'Settings');
export const Settings2 = g(P.GearSix, 'Settings2');
export const Share2 = g(P.ShareNetwork, 'Share2');
export const Shield = g(P.Shield, 'Shield');
export const ShieldAlert = g(P.ShieldWarning, 'ShieldAlert');
export const ShieldCheck = g(P.ShieldCheck, 'ShieldCheck');
export const Sliders = g(P.Sliders, 'Sliders');
export const Smartphone = g(P.DeviceMobile, 'Smartphone');
export const Smile = g(P.Smiley, 'Smile');
export const Stamp = g(P.Stamp, 'Stamp');
export const Sun = g(P.Sun, 'Sun');
export const Target = g(P.Target, 'Target');
export const Trash2 = g(P.Trash, 'Trash2');
export const TrendingDown = g(P.TrendDown, 'TrendingDown');
export const TrendingUp = g(P.TrendUp, 'TrendingUp');
export const Trophy = g(P.Trophy, 'Trophy');
export const Type = g(P.TextT, 'Type');
export const Upload = g(P.UploadSimple, 'Upload');
export const UserCheck = g(P.UserCheck, 'UserCheck');
export const UserPlus = g(P.UserPlus, 'UserPlus');
export const Users = g(P.Users, 'Users');
export const Video = g(P.VideoCamera, 'Video');
export const VideoOff = g(P.VideoCameraSlash, 'VideoOff');
export const Wallet = g(P.Wallet, 'Wallet');
export const WalletCards = g(P.Cardholder, 'WalletCards');
export const Wifi = g(P.WifiHigh, 'Wifi');
export const Wrench = g(P.Wrench, 'Wrench');
export const X = g(P.X, 'X');
export const XCircle = g(P.XCircle, 'XCircle');
export const Zap = g(P.Lightning, 'Zap');
export const ScreenShare = g(P.Screencast, 'ScreenShare');
export const Monitor = g(P.Monitor, 'Monitor');
export const Table = g(P.Table, 'Table');
export const BarChart3 = g(P.ChartBar, 'BarChart3');
export const FilePlus = g(P.FilePlus, 'FilePlus');
export const FolderPlus = g(P.FolderPlus, 'FolderPlus');
export const StickyNoteIcon = g(P.Note, 'StickyNoteIcon');
export const Move = g(P.ArrowsOutCardinal, 'Move');
export const Unlock = g(P.LockOpen, 'Unlock');
export const ScanLine = g(P.Scan, 'ScanLine');
export const Hand = g(P.HandPalm, 'Hand');
export const Maximize2 = g(P.ArrowsOutSimple, 'Maximize2');
export const Minimize2 = g(P.ArrowsInSimple, 'Minimize2');
export const Link2 = g(P.Link, 'Link2');
export const Layers = g(P.Stack, 'Layers');
export const LayoutTemplate = g(P.Layout, 'LayoutTemplate');
export const Columns = g(P.Columns, 'Columns');
export const Rows = g(P.Rows, 'Rows');
export const PlusCircle = g(P.PlusCircle, 'PlusCircle');
export const Timer = g(P.Timer, 'Timer');
export const Laptop = g(P.Laptop, 'Laptop');
export const HelpCircle = g(P.Question, 'HelpCircle');
export const Compass = g(P.Compass, 'Compass');
export const Lightbulb = g(P.Lightbulb, 'Lightbulb');
export const CursorClick = g(P.CursorClick, 'CursorClick');

