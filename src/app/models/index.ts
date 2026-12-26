export interface Specialist {
  id: string;
  name: string;
  email: string;
  specialty: string;
  phone: string;
  role?: 'admin' | 'specialist';
  isActive: boolean;
  password?: string;
  isPasswordSet?: boolean;
  createdAt: string;
}

export interface CoverChildProfile {
  name: string;
  age: number;
  diagnosis: string;
  guardianName: string;
  guardianPhone: string;
  sessionPrice?: number;
  scheduleDays?: string[];
  sessionDurationMinutes?: number;
  defaultStartTime?: string;
  defaultEndTime?: string;
  notes?: string;
}

export interface Child {
  id: string;
  name: string;
  age: number;
  diagnosis: string;
  guardianName: string;
  guardianPhone: string;
  specialistId: string;
  sessionPrice?: number;
  scheduleDays?: string[]; // Canonical Arabic day names: 'السبت'..'الجمعة'
  sessionDurationMinutes?: number;
  defaultStartTime?: string; // "HH:mm"
  defaultEndTime?: string;   // "HH:mm"
  notes?: string;
  sortOrder?: number;
  createdAt: string;
}

export type AttendanceStatus = 'attended' | 'cancelled' | 'absent';

export function isBillableSessionStatus(status: AttendanceStatus): boolean {
  return status === 'attended' || status === 'absent';
}

export interface SessionRecord {
  id: string;
  childId: string;
  specialistId: string;
  date: string; // format YYYY-MM-DD
  status: AttendanceStatus;
  price?: number;
  startTime?: string;       // "HH:mm"
  endTime?: string;         // "HH:mm"
  durationMinutes?: number;
  isCover?: boolean;
  coveredSpecialistName?: string;
  coveredSpecialistId?: string;
  coverChildData?: CoverChildProfile; // For extra cover-only child not in permanent Children list
  notes?: string;
  createdAt: string;
}

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'specialist';
  isActive: boolean;
  specialty?: string;
  phone?: string;
}

export interface UserCloudSettings {
  enablePriceCalculation: boolean;
  defaultSessionPrice: number;
}

export interface SystemSettings {
  enablePriceCalculation: boolean;
  defaultSessionPrice: number;
  theme: 'light' | 'dark';
}
