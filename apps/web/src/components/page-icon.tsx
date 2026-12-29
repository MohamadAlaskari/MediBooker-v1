import type { PageIcon as PageIconName } from '@medibooker/api-client';
import {
  Accessibility,
  Activity,
  Apple,
  AudioWaveform,
  Baby,
  Bandage,
  Bone,
  Brain,
  Bus,
  CalendarCheck,
  Car,
  ClipboardList,
  Clock,
  CreditCard,
  Droplet,
  Ear,
  Eye,
  FileText,
  Flower2,
  Globe,
  HeartHandshake,
  HeartPulse,
  Info,
  Phone,
  Pill,
  ShieldCheck,
  Stethoscope,
  Syringe,
  TestTube,
  Users,
  type LucideIcon,
  type LucideProps,
} from 'lucide-react';
import type { ReactNode } from 'react';

const ICONS: Readonly<Record<PageIconName, LucideIcon>> = {
  stethoscope: Stethoscope,
  'heart-pulse': HeartPulse,
  syringe: Syringe,
  droplet: Droplet,
  'test-tube': TestTube,
  pill: Pill,
  activity: Activity,
  'audio-waveform': AudioWaveform,
  bone: Bone,
  brain: Brain,
  eye: Eye,
  ear: Ear,
  baby: Baby,
  'flower-2': Flower2,
  bandage: Bandage,
  apple: Apple,
  'clipboard-list': ClipboardList,
  'file-text': FileText,
  'shield-check': ShieldCheck,
  'heart-handshake': HeartHandshake,
  users: Users,
  clock: Clock,
  'calendar-check': CalendarCheck,
  globe: Globe,
  'credit-card': CreditCard,
  bus: Bus,
  car: Car,
  accessibility: Accessibility,
  phone: Phone,
  info: Info,
};

/** One of the icons a practice chooses from for its services and its page (W13, W20). */
export function PageIcon({
  name,
  ...props
}: Omit<LucideProps, 'name' | 'ref'> & { readonly name: PageIconName }): ReactNode {
  const Icon = ICONS[name];
  return <Icon aria-hidden {...props} />;
}
