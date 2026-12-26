import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { ChildrenComponent } from './components/children/children.component';
import { DataService } from './services/data.service';
import { AuthService, ADMIN_EMAIL } from './services/auth.service';
import { AdminSpecialistsComponent } from './components/admin-specialists/admin-specialists.component';
import { stripUndefined } from './services/firebase.service';
import {
  normalizeArabicText,
  areArabicNamesEqual,
  doesArabicNameMatch,
  formatArabicDate,
  formatCurrency,
  getArabicDayName,
  getTodayString,
  formatDateKey,
  calculateDurationMinutes,
  formatSessionTiming,
  getDayNameFromDateKey,
  calculateFreeTimeGap,
  computeEffectiveEndTime,
  formatLocalizedCurrency,
  translateWeekDay
} from './utils/arabic-utils';
import { DashboardComponent } from './components/dashboard/dashboard.component';
import { AttendanceComponent } from './components/attendance/attendance.component';
import { FinanceComponent } from './components/finance/finance.component';
import { LanguageService } from './services/language.service';
import { ToastService } from './services/toast.service';

// Polyfill localStorage in test environment if missing
const storageMap = new Map<string, string>();
const mockLocalStorage = {
  getItem: (key: string) => storageMap.get(key) ?? null,
  setItem: (key: string, value: string) => storageMap.set(key, value),
  removeItem: (key: string) => storageMap.delete(key),
  clear: () => storageMap.clear(),
  get length() { return storageMap.size; },
  key: (index: number) => Array.from(storageMap.keys())[index] ?? null
};

if (typeof globalThis.localStorage === 'undefined' || !globalThis.localStorage) {
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockLocalStorage,
    writable: true,
    configurable: true
  });
}

describe('Arabic Utils', () => {
  it('should normalize different Arabic letter forms correctly', () => {
    expect(normalizeArabicText('أحمد')).toBe('احمد');
    expect(normalizeArabicText('إبراهيم')).toBe('ابراهيم');
    expect(normalizeArabicText('آمال')).toBe('امال');
    expect(normalizeArabicText('سارة')).toBe('ساره');
    expect(normalizeArabicText('علي')).toBe('علي');
    expect(normalizeArabicText('  محمود   علي  ')).toBe('محمود علي');
  });

  it('should strip Arabic diacritics (tashkeel) and tatweel', () => {
    expect(normalizeArabicText('مُحَمَّد')).toBe('محمد');
    expect(normalizeArabicText('أَحْمَدْ')).toBe('احمد');
    expect(normalizeArabicText('مـحـمـد')).toBe('محمد');
    expect(normalizeArabicText('ٱحمد')).toBe('احمد');
  });

  it('should match equivalent Arabic names including compound variations', () => {
    expect(areArabicNamesEqual('أحمد خالد عبدالستار', 'احمد خالد عبدالستار')).toBe(true);
    expect(areArabicNamesEqual('أحمد خالد عبد الستار', 'احمد خالد عبدالستار')).toBe(true);
    expect(areArabicNamesEqual('سارة محمود', 'ساره محمود')).toBe(true);
    expect(areArabicNamesEqual('محمد ياسين', 'محمد  ياسين')).toBe(true);
  });

  it('should match names across common honorific prefixes', () => {
    expect(areArabicNamesEqual('د. سارة محمود', 'سارة محمود')).toBe(true);
    expect(areArabicNamesEqual('دكتور حسام عادل', 'حسام عادل')).toBe(true);
    expect(areArabicNamesEqual('أ. محمد ياسين', 'محمد ياسين')).toBe(true);
  });

  it('should reject empty or sub-2-char input in doesArabicNameMatch', () => {
    expect(doesArabicNameMatch('', 'د. سارة محمود')).toBe(false);
    expect(doesArabicNameMatch(' ', 'د. سارة محمود')).toBe(false);
    expect(doesArabicNameMatch('د', 'د. سارة محمود')).toBe(false);
    expect(doesArabicNameMatch('سارة', 'د. سارة محمود')).toBe(true);
  });

  it('should format Arabic date with Arabic day and month names', () => {
    const formatted = formatArabicDate('2026-11-12');
    expect(formatted).toContain('نوفمبر');
    expect(formatted).toContain('2026');
  });

  it('should generate consistent local date keys avoiding timezone shifts', () => {
    const date = new Date(2026, 10, 15);
    expect(formatDateKey(date)).toBe('2026-11-15');
  });

  it('should format currency with Egyptian pound label', () => {
    const formatted = formatCurrency(1500);
    expect(formatted).toContain('ج.م');
  });
});

describe('DataService (Zero Dummy Data)', () => {
  let service: DataService;

  beforeEach(() => {
    storageMap.clear();
    TestBed.configureTestingModule({
      providers: [DataService]
    });
    service = TestBed.inject(DataService);
  });

  it('should start completely empty without any hardcoded dummy data', () => {
    expect(service.specialists().length).toBe(0);
    expect(service.children().length).toBe(0);
    expect(service.sessions().length).toBe(0);
    expect(service.settings().enablePriceCalculation).toBe(false);
    expect(service.settings().defaultSessionPrice).toBe(0);
  });

  it('should add a new child successfully', () => {
    const newChild = service.addChild({
      name: 'طارق زياد',
      age: 6,
      diagnosis: '',
      guardianName: 'زياد طارق',
      guardianPhone: '',
      specialistId: 'spec-1',
      notes: ''
    });

    expect(service.children().length).toBe(1);
    expect(newChild.name).toBe('طارق زياد');
    expect(service.getChildById(newChild.id)).toBeDefined();
  });

  it('should add a group of children in bulk', () => {
    const group = [
      {
        name: 'كريم حسني',
        age: 5,
        diagnosis: '',
        guardianName: '',
        guardianPhone: '',
        specialistId: '',
        notes: ''
      },
      {
        name: 'سلمى وائل',
        age: 6,
        diagnosis: '',
        guardianName: '',
        guardianPhone: '',
        specialistId: '',
        notes: ''
      }
    ];

    const added = service.addChildrenGroup(group);
    expect(added.length).toBe(2);
    expect(service.children().length).toBe(2);
    expect(service.children().some(c => c.name === 'كريم حسني')).toBe(true);
    expect(service.children().some(c => c.name === 'سلمى وائل')).toBe(true);
  });

  it('should record attendance (attended or absent) with date lookup', () => {
    const today = getTodayString();
    const spec = service.addSpecialist('سارة محمود', 'تخاطب', '');
    const child = service.addChild({
      name: 'يوسف أحمد',
      age: 5,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: spec.id,
      notes: ''
    });

    const session = service.recordAttendance(child.id, spec.id, today, 'attended');
    expect(session.status).toBe('attended');

    const lookup = service.getSessionForChildAndDate(child.id, today);
    expect(lookup).toBeDefined();
    expect(lookup?.status).toBe('attended');

    const updated = service.recordAttendance(child.id, spec.id, today, 'absent');
    expect(updated.status).toBe('absent');
    expect(service.getTodaySessionForChild(child.id)?.status).toBe('absent');
  });

  it('should allow enabling session calculation without forcing a price', () => {
    const today = getTodayString();
    const spec = service.addSpecialist('سارة محمود', '', '');
    const child = service.addChild({
      name: 'يوسف',
      age: 5,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: spec.id,
      notes: ''
    });
    service.recordAttendance(child.id, spec.id, today, 'attended');

    service.setPriceCalculationEnabled(true);
    expect(service.settings().enablePriceCalculation).toBe(true);
    expect(service.settings().defaultSessionPrice).toBe(0);
    expect(service.totalAttendedSessions()).toBe(1);
    expect(service.totalCalculatedEarnings()).toBe(0);

    // Optionally add a price later
    service.setDefaultSessionPrice(200);
    expect(service.totalCalculatedEarnings()).toBe(200);
  });

  it('should allow Admin to add a specialist with registration date', () => {
    const spec = service.addSpecialist('د. حسام عادل', 'تعديل سلوك', '01099887766', '2026-11-10');

    expect(service.specialists().length).toBe(1);
    expect(spec.name).toBe('د. حسام عادل');
    expect(spec.createdAt).toBe('2026-11-10');
    expect(spec.isPasswordSet).toBe(false);
  });
});

async function loginActiveSpecialist(
  authService: AuthService,
  dataService: DataService,
  name: string,
  specialty = '',
  email?: string
) {
  const uniqueEmail = email || `spec.${Date.now()}.${Math.random().toString(36).slice(2, 6)}@zowad.test`;
  await authService.registerSpecialist({
    name,
    email: uniqueEmail,
    password: 'password123',
    specialty,
    phone: ''
  });
  const spec = dataService.specialists().find(s => s.email === uniqueEmail)!;
  dataService.setSpecialistActive(spec.id, true);
  await authService.loginWithEmail(uniqueEmail, 'password123');
  return dataService.specialists().find(s => s.id === spec.id)!;
}

describe('AuthService (Firebase Email Auth & Activation Workflow)', () => {
  let authService: AuthService;
  let dataService: DataService;

  beforeEach(async () => {
    storageMap.clear();
    await TestBed.configureTestingModule({
      imports: [App, AdminSpecialistsComponent],
      providers: [AuthService, DataService]
    }).compileComponents();
    dataService = TestBed.inject(DataService);
    authService = TestBed.inject(AuthService);
  });

  it('should start unauthenticated without dummy user auto-login', () => {
    expect(authService.currentUser()).toBeNull();
    expect(authService.isAuthenticated()).toBe(false);
  });

  it('should log in Admin Ahmed Khaled via ahmed.k.abdulsattar@gmail.com as active admin immediately', async () => {
    const badEmail = await authService.loginWithEmail('not-an-email', '123456');
    expect(badEmail.success).toBe(false);

    const shortPass = await authService.loginWithEmail(ADMIN_EMAIL, '123');
    expect(shortPass.success).toBe(false);

    const result = await authService.loginWithEmail(ADMIN_EMAIL, 'adminPass123');
    expect(result.success).toBe(true);
    expect(authService.currentUser()?.email).toBe(ADMIN_EMAIL);
    expect(authService.isAdmin()).toBe(true);
    expect(authService.isActiveUser()).toBe(true);
    expect(authService.isPendingActivation()).toBe(false);
  });

  it('should register new specialist as inactive, block workspace with WhatsApp 01028777709 gate, and unlock when Admin activates', async () => {
    const reg = await authService.registerSpecialist({
      name: 'سارة محمود',
      email: 'sara@zowad.test',
      password: 'saraPassword',
      specialty: 'تخاطب',
      phone: '01012345678'
    });

    expect(reg.success).toBe(true);
    expect(reg.isPendingActivation).toBe(true);
    expect(authService.isPendingActivation()).toBe(true);
    expect(authService.isActiveUser()).toBe(false);

    // WhatsApp activation link must target 01028777709 (20102877709)
    const waUrl = authService.getAdminWhatsAppUrl();
    expect(waUrl).toContain('https://wa.me/20102877709?text=');

    // App component renders activation gate and hides workspace tabs
    const appFixture = TestBed.createComponent(App);
    appFixture.detectChanges();
    const appEl = appFixture.nativeElement as HTMLElement;
    expect(appEl.querySelector('.activation-gate-card')).not.toBeNull();
    expect(appEl.querySelector('.btn-whatsapp-activate')?.getAttribute('href')).toContain('20102877709');
    expect(appEl.querySelector('app-attendance')).toBeNull();

    // Admin activates specialist
    const specId = authService.currentUser()!.id;
    dataService.setSpecialistActive(specId, true);
    appFixture.detectChanges();

    expect(authService.isPendingActivation()).toBe(false);
    expect(authService.isActiveUser()).toBe(true);
    expect(appEl.querySelector('.activation-gate-card')).toBeNull();
    expect(appEl.querySelector('app-attendance')).not.toBeNull();

    // Admin deactivates specialist -> immediately locked out again
    dataService.setSpecialistActive(specId, false);
    appFixture.detectChanges();
    expect(authService.isPendingActivation()).toBe(true);
    expect(appEl.querySelector('.activation-gate-card')).not.toBeNull();
  });

  it('should classify active and inactive specialists in AdminSpecialistsComponent and support activation/deactivation', async () => {
    // Register two specialists (both start inactive)
    await authService.registerSpecialist({
      name: 'أخصائي 1',
      email: 'spec1@zowad.test',
      password: 'password123',
      specialty: 'تخاطب',
      phone: '01011111111'
    });
    await authService.logout();

    await authService.registerSpecialist({
      name: 'أخصائي 2',
      email: 'spec2@zowad.test',
      password: 'password123',
      specialty: 'تنمية مهارات',
      phone: '01022222222'
    });
    await authService.logout();

    // Admin signs in
    await authService.loginWithEmail(ADMIN_EMAIL, 'adminPass123');

    const fixture = TestBed.createComponent(AdminSpecialistsComponent);
    const comp = fixture.componentInstance;

    expect(comp.allSpecialists().length).toBe(2);
    expect(comp.inactiveSpecialists().length).toBe(2);
    expect(comp.activeSpecialists().length).toBe(0);

    // Activate specialist 1
    const spec1 = comp.allSpecialists().find(s => s.email === 'spec1@zowad.test')!;
    comp.activateSpecialist(spec1);

    expect(comp.activeSpecialists().length).toBe(1);
    expect(comp.inactiveSpecialists().length).toBe(1);

    comp.setStatusTab('active');
    expect(comp.filteredSpecialists().map(s => s.email)).toEqual(['spec1@zowad.test']);

    comp.setStatusTab('inactive');
    expect(comp.filteredSpecialists().map(s => s.email)).toEqual(['spec2@zowad.test']);

    // Deactivate specialist 1 via DataService (confirm bypass in test)
    dataService.setSpecialistActive(spec1.id, false);
    expect(comp.activeSpecialists().length).toBe(0);
    expect(comp.inactiveSpecialists().length).toBe(2);
  });

  it('should support logging out cleanly and stripping undefined for Firestore writes', async () => {
    await authService.loginWithEmail(ADMIN_EMAIL, 'adminPass123');
    expect(authService.isAuthenticated()).toBe(true);

    await authService.logout();
    expect(authService.currentUser()).toBeNull();
    expect(authService.isAuthenticated()).toBe(false);

    const cleaned = stripUndefined({ a: 1, b: undefined, nested: { x: 'ok', y: undefined } });
    expect(cleaned).toEqual({ a: 1, nested: { x: 'ok' } });
  });
});

describe('ChildrenComponent Privacy & Specialist Isolation', () => {
  let authService: AuthService;
  let dataService: DataService;

  beforeEach(() => {
    storageMap.clear();
    TestBed.configureTestingModule({
      imports: [ChildrenComponent],
      providers: [AuthService, DataService]
    });
    authService = TestBed.inject(AuthService);
    dataService = TestBed.inject(DataService);
  });

  it('should not expose children when unauthenticated or to admin or across specialists', async () => {
    const spec1 = await loginActiveSpecialist(authService, dataService, 'سارة', 'تخاطب', 'sara1@zowad.test');
    dataService.addChild({
      name: 'كريم',
      age: 5,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: spec1.id,
      notes: ''
    });
    await authService.logout();

    const fixture = TestBed.createComponent(ChildrenComponent);
    const comp = fixture.componentInstance;
    comp.selectDayFilter('all');

    // 1. Unauthenticated: 0 children visible
    expect(authService.isAuthenticated()).toBe(false);
    expect(comp.filteredChildren().length).toBe(0);

    // 2. Admin logged in: 0 children visible initially (cannot see specialist 1 children)
    await authService.loginWithEmail(ADMIN_EMAIL, 'adminPass123');
    expect(authService.isAdmin()).toBe(true);
    expect(comp.filteredChildren().length).toBe(0);

    // Admin can also add their own children
    dataService.addChild({
      name: 'علي',
      age: 6,
      diagnosis: 'توحد',
      guardianName: 'محمد',
      guardianPhone: '01011111111',
      specialistId: authService.currentUser()!.id
    });
    expect(comp.filteredChildren().length).toBe(1);
    expect(comp.filteredChildren()[0].name).toBe('علي');

    // 3. Specialist 2 logged in: 0 children visible (cannot see Admin or Specialist 1 children)
    const spec2 = await loginActiveSpecialist(authService, dataService, 'محمود', 'سلوك', 'mahmoud@zowad.test');
    expect(authService.currentUser()?.id).toBe(spec2.id);
    expect(comp.filteredChildren().length).toBe(0);

    // 4. Specialist 1 logged in: sees only their own child
    await authService.loginWithEmail('sara1@zowad.test', 'password123');
    expect(authService.currentUser()?.id).toBe(spec1.id);
    expect(comp.filteredChildren().length).toBe(1);
    expect(comp.filteredChildren()[0].name).toBe('كريم');
  });

  it('should automatically default day filter to today and classify children by scheduleDays', async () => {
    const spec = await loginActiveSpecialist(authService, dataService, 'سارة', 'تخاطب');

    const todayName = getArabicDayName();
    const otherDay = todayName === 'السبت' ? 'الأحد' : 'السبت';

    dataService.addChild({
      name: 'طفل اليوم',
      age: 5,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: spec.id,
      scheduleDays: [todayName]
    });

    dataService.addChild({
      name: 'طفل يوم آخر',
      age: 6,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: spec.id,
      scheduleDays: [otherDay]
    });

    const fixture = TestBed.createComponent(ChildrenComponent);
    const comp = fixture.componentInstance;

    // Defaults to today's day automatically
    expect(comp.selectedDayFilter()).toBe(todayName);
    expect(comp.filteredChildren().length).toBe(1);
    expect(comp.filteredChildren()[0].name).toBe('طفل اليوم');

    // Switching to otherDay shows that day's child
    comp.selectDayFilter(otherDay);
    expect(comp.filteredChildren().length).toBe(1);
    expect(comp.filteredChildren()[0].name).toBe('طفل يوم آخر');

    // Switching to 'all' shows all children
    comp.selectDayFilter('all');
    expect(comp.filteredChildren().length).toBe(2);
  });
});

describe('App Component', () => {
  beforeEach(async () => {
    storageMap.clear();
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  it('should default home page to days tab (Days Log)', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
    expect(app.currentTab()).toBe('days');
  });

  it('should render Zowad center header title without Wadaq', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    const brandText = compiled.querySelector('.brand-name')?.textContent || '';
    expect(brandText).toContain('مركز زود للرعاية والتأهيل');
    expect(brandText).not.toContain('ودق');
    expect(brandText).not.toContain('وَدَق');
  });

  it('should render required footer attribution with Eng. Mohamed Khaled portfolio link and copyable phone', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    const attribution = compiled.querySelector('.developer-attribution');
    expect(attribution).toBeTruthy();
    expect(attribution?.textContent).toContain('designed with Eng.Mohamed Khaled');
    expect(attribution?.textContent).toContain('01024891448');

    const link = compiled.querySelector('.attribution-link') as HTMLAnchorElement;
    expect(link?.href).toBe('https://mohamedkhaled-dev-portfolio.vercel.app/');

    const phoneBtn = compiled.querySelector('.phone-copy-pill');
    expect(phoneBtn).toBeTruthy();
  });

  it('should switch between tabs including children and dashboard tabs', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.setTab('children');
    expect(app.currentTab()).toBe('children');
    app.setTab('dashboard');
    expect(app.currentTab()).toBe('dashboard');
  });
});

describe('Child Schedule Days & Attend/Cancel/No Show & Cover Sessions', () => {
  let dataService: DataService;

  beforeEach(() => {
    storageMap.clear();
    TestBed.configureTestingModule({
      providers: [DataService]
    });
    dataService = TestBed.inject(DataService);
  });

  it('should support saving and updating child weekly scheduleDays', () => {
    const child = dataService.addChild({
      name: 'عمر شريف',
      age: 7,
      diagnosis: 'فرط حركة',
      guardianName: '',
      guardianPhone: '',
      specialistId: 'spec-1',
      notes: '',
      scheduleDays: ['السبت', 'الإثنين', 'الأربعاء']
    });

    expect(child.scheduleDays).toEqual(['السبت', 'الإثنين', 'الأربعاء']);
    const fetched = dataService.getChildById(child.id);
    expect(fetched?.scheduleDays).toContain('السبت');
    expect(fetched?.scheduleDays).toContain('الأربعاء');

    // Update schedule
    dataService.updateChild({
      ...child,
      scheduleDays: ['الأحد', 'الثلاثاء']
    });
    const updated = dataService.getChildById(child.id);
    expect(updated?.scheduleDays).toEqual(['الأحد', 'الثلاثاء']);
  });

  it('should support Attend, Cancel, No Show attendance statuses', () => {
    const today = getTodayString();
    const child = dataService.addChild({
      name: 'زين أحمد',
      age: 4,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: 'spec-1',
      notes: ''
    });

    // 1. Attend
    const s1 = dataService.recordAttendance(child.id, 'spec-1', today, 'attended');
    expect(s1.status).toBe('attended');

    // 2. Cancel
    const s2 = dataService.recordAttendance(child.id, 'spec-1', today, 'cancelled');
    expect(s2.status).toBe('cancelled');

    // 3. No Show (absent)
    const s3 = dataService.recordAttendance(child.id, 'spec-1', today, 'absent');
    expect(s3.status).toBe('absent');
  });

  it('should include No Show (absent) in billable earnings and exclude Cancel', () => {
    dataService.setPriceCalculationEnabled(true);
    dataService.setDefaultSessionPrice(200);

    const c1 = dataService.addChild({
      name: 'طفل 1',
      age: 5,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: 'spec-1'
    });
    const c2 = dataService.addChild({
      name: 'طفل 2',
      age: 5,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: 'spec-1'
    });
    const c3 = dataService.addChild({
      name: 'طفل 3',
      age: 5,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: 'spec-1'
    });

    const today = getTodayString();
    dataService.recordAttendance(c1.id, 'spec-1', today, 'attended');   // +200
    dataService.recordAttendance(c2.id, 'spec-1', today, 'absent');     // +200 (No Show = billable)
    dataService.recordAttendance(c3.id, 'spec-1', today, 'cancelled');  // +0   (Cancel = not billable)

    expect(dataService.totalBillableSessions()).toBe(2);
    expect(dataService.totalCalculatedEarnings()).toBe(400);
  });

  it('should allow clearing accidental attendance completely', () => {
    const today = getTodayString();
    const child = dataService.addChild({
      name: 'ليلى هاني',
      age: 5,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: 'spec-1',
      notes: ''
    });

    // Mark attended by mistake
    dataService.recordAttendance(child.id, 'spec-1', today, 'attended');
    expect(dataService.getSessionForChildAndDate(child.id, today)).toBeDefined();

    // Cancel / remove accidental attendance
    const removed = dataService.removeAttendance(child.id, today);
    expect(removed).toBe(true);
    expect(dataService.getSessionForChildAndDate(child.id, today)).toBeUndefined();
  });

  it('should record cover session for absent colleague with isCover and colleague name', () => {
    const today = getTodayString();
    const child = dataService.addChild({
      name: 'أحمد ماهر',
      age: 6,
      diagnosis: 'تأخر نمو لغوي',
      guardianName: '',
      guardianPhone: '',
      specialistId: 'spec-colleague',
      notes: ''
    });

    const coverSession = dataService.recordAttendance(
      child.id,
      'spec-covering',
      today,
      'attended',
      250,
      'جلسة تغطية لغياب الزميل',
      true,
      'د. حسام عادل',
      'spec-colleague'
    );

    expect(coverSession.isCover).toBe(true);
    expect(coverSession.coveredSpecialistName).toBe('د. حسام عادل');
    expect(coverSession.coveredSpecialistId).toBe('spec-colleague');
    expect(coverSession.specialistId).toBe('spec-covering');
    expect(coverSession.price).toBe(250);
  });

  it('should calculate session duration and format timing correctly', () => {
    const dur1 = calculateDurationMinutes('10:00', '10:45');
    expect(dur1).toBe(45);

    const dur2 = calculateDurationMinutes('09:15', '10:30');
    expect(dur2).toBe(75);

    const formatted = formatSessionTiming('10:00', '10:45', 45);
    expect(formatted).toContain('10:00');
    expect(formatted).toContain('10:45');
    expect(formatted).toContain('45 دقيقة');
  });

  it('should save session duration and timing on Child and inherit in recorded session', () => {
    const child = dataService.addChild({
      name: 'سامر وليد',
      age: 6,
      diagnosis: 'تأخر نمو لغوي',
      guardianName: '',
      guardianPhone: '',
      specialistId: 'spec-1',
      defaultStartTime: '10:00',
      defaultEndTime: '10:45',
      sessionDurationMinutes: 45
    });

    expect(child.defaultStartTime).toBe('10:00');
    expect(child.defaultEndTime).toBe('10:45');
    expect(child.sessionDurationMinutes).toBe(45);

    const today = getTodayString();
    const session = dataService.recordAttendance(child.id, 'spec-1', today, 'attended');
    expect(session.startTime).toBe('10:00');
    expect(session.endTime).toBe('10:45');
    expect(session.durationMinutes).toBe(45);
  });

  it('should compute monthly-only analytics with No Show billable, Cover details, and child detail modal', async () => {
    dataService.setPriceCalculationEnabled(true);
    dataService.setDefaultSessionPrice(200);

    const authService = TestBed.inject(AuthService);
    const spec = await loginActiveSpecialist(authService, dataService, 'أحمد سامي', 'تخاطب');
    const child = dataService.addChild({
      name: 'كريم هاني',
      age: 7,
      diagnosis: 'تأخر لغوي',
      guardianName: 'هاني محمد',
      guardianPhone: '01012345678',
      specialistId: spec.id,
      scheduleDays: ['السبت', 'الإثنين']
    });

    // November 2026 sessions
    dataService.recordAttendance(child.id, spec.id, '2026-11-10', 'attended');   // +200
    dataService.recordAttendance(child.id, spec.id, '2026-11-11', 'absent');     // +200 (No Show = billable)
    dataService.recordAttendance(child.id, spec.id, '2026-11-12', 'cancelled');  // +0

    // Extra cover child session in November 2026 (NOT added to permanent children)
    dataService.recordExtraCoverSession(
      spec.id,
      '2026-11-15',
      'attended',
      {
        name: 'عمر تغطية',
        age: 6,
        diagnosis: 'تعديل سلوك',
        guardianName: 'محمود عمر',
        guardianPhone: '01199887766',
        defaultStartTime: '12:00',
        defaultEndTime: '12:45',
        sessionDurationMinutes: 45
      },
      'د. سارة محمود',
      250
    );

    // October 2026 session (different month — must NOT appear in November analytics)
    dataService.recordAttendance(child.id, spec.id, '2026-10-20', 'attended');

    const fixture = TestBed.createComponent(DashboardComponent);
    const comp = fixture.componentInstance;
    comp.onYearSelect(2026);
    comp.onMonthSelect(10); // 0-indexed: 10 = November

    // Monthly KPIs strictly for November 2026
    expect(comp.monthlyAttendedCount()).toBe(2); // Karim + Omar Cover
    expect(comp.monthlyNoShowCount()).toBe(1);   // Karim No Show
    expect(comp.monthlyCancelledCount()).toBe(1);
    expect(comp.monthlyBillableCount()).toBe(3); // 2 Attend + 1 No Show
    expect(comp.monthlyCalculatedEarnings()).toBe(650); // 200 + 200 + 250

    // Permanent children list must still contain ONLY Karim (not Omar Cover)
    expect(dataService.children().length).toBe(1);

    // Monthly table includes both Karim (regular) and Omar (extra cover child)
    const rows = comp.monthlyChildrenAnalytics();
    expect(rows.length).toBe(2);

    const karimRow = rows.find(r => r.name === 'كريم هاني')!;
    expect(karimRow.billableCount).toBe(2);
    expect(karimRow.attendedSessions.length).toBe(1);
    expect(karimRow.noShowSessions.length).toBe(1);
    expect(karimRow.cancelledSessions.length).toBe(1);
    expect(karimRow.hasCover).toBe(false);

    const omarRow = rows.find(r => r.name === 'عمر تغطية')!;
    expect(omarRow.isExtraCoverChild).toBe(true);
    expect(omarRow.hasCover).toBe(true);
    expect(omarRow.coveredSpecialistNames).toContain('د. سارة محمود');
    expect(omarRow.billableCount).toBe(1);
    expect(omarRow.monthlyCost).toBe(250);

    // Open child detail modal
    comp.openChildDetail(omarRow);
    expect(comp.selectedChildDetail()?.name).toBe('عمر تغطية');
    expect(comp.selectedChildDetail()?.coveredSpecialistNames).toContain('د. سارة محمود');

    // Switching to October 2026 shows only the October session
    comp.onMonthSelect(9); // October
    expect(comp.monthlyBillableCount()).toBe(1);
    expect(comp.monthlyCalculatedEarnings()).toBe(200);
  });
});

describe('New Features: Undo, Manual Reordering, Free-Time Gaps, Days/Children Roles & EN/LTR', () => {
  let dataService: DataService;
  let authService: AuthService;
  let langService: LanguageService;
  let toastService: ToastService;

  beforeEach(() => {
    storageMap.clear();
    TestBed.configureTestingModule({
      imports: [AttendanceComponent, ChildrenComponent, DashboardComponent],
      providers: [DataService, AuthService, LanguageService, ToastService]
    });
    dataService = TestBed.inject(DataService);
    authService = TestBed.inject(AuthService);
    langService = TestBed.inject(LanguageService);
    toastService = TestBed.inject(ToastService);
    langService.setLanguage('ar');
  });

  it('should undo an accidentally recorded session and restore all calculations cleanly', async () => {
    dataService.setPriceCalculationEnabled(true);
    dataService.setDefaultSessionPrice(150);

    const spec = await loginActiveSpecialist(authService, dataService, 'منى علي', 'تخاطب');
    const child = dataService.addChild({
      name: 'آدم طارق',
      age: 5,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: spec.id
    });

    expect(dataService.totalBillableSessions()).toBe(0);
    expect(dataService.totalCalculatedEarnings()).toBe(0);

    // Accidentally record Attend
    const sess = dataService.recordAttendance(child.id, spec.id, '2026-12-01', 'attended');
    expect(dataService.totalBillableSessions()).toBe(1);
    expect(dataService.totalCalculatedEarnings()).toBe(150);

    // Toast should carry an Undo action
    const undoToast = toastService.toasts().find(t => !!t.undoAction);
    expect(undoToast).toBeDefined();

    // Trigger Undo via toast — reverts everything back to 0
    toastService.triggerUndo(undoToast!.id);
    expect(dataService.sessions().length).toBe(0);
    expect(dataService.totalBillableSessions()).toBe(0);
    expect(dataService.totalCalculatedEarnings()).toBe(0);

    // Also test direct undoSession
    const sess2 = dataService.recordAttendance(child.id, spec.id, '2026-12-02', 'absent');
    expect(dataService.totalBillableSessions()).toBe(1);
    dataService.undoSession(sess2.id);
    expect(dataService.totalBillableSessions()).toBe(0);
    expect(dataService.sessions().find(s => s.id === sess.id)).toBeUndefined();
  });

  it('should revert status overwrite back to previous status when undone via toast', () => {
    const spec = dataService.addSpecialist('منى علي', 'تخاطب', '');
    const child = dataService.addChild({
      name: 'سيف',
      age: 6,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: spec.id
    });

    dataService.recordAttendance(child.id, spec.id, '2026-12-03', 'cancelled');
    expect(dataService.getSessionForChildAndDate(child.id, '2026-12-03')?.status).toBe('cancelled');

    // Accidentally overwrite with attended
    dataService.recordAttendance(child.id, spec.id, '2026-12-03', 'attended');
    expect(dataService.getSessionForChildAndDate(child.id, '2026-12-03')?.status).toBe('attended');

    const latestUndoToast = [...toastService.toasts()].reverse().find(t => !!t.undoAction);
    expect(latestUndoToast).toBeDefined();
    toastService.triggerUndo(latestUndoToast!.id);

    // Restored to cancelled!
    expect(dataService.getSessionForChildAndDate(child.id, '2026-12-03')?.status).toBe('cancelled');
  });

  it('should calculate free-time gaps between consecutive sessions accurately', () => {
    // 10:45 to 11:30 => 45 min gap
    const gap = calculateFreeTimeGap('10:45', '11:30');
    expect(gap).toEqual({ startTime: '10:45', endTime: '11:30', durationMinutes: 45 });

    // Back-to-back => null
    expect(calculateFreeTimeGap('10:45', '10:45')).toBeNull();

    // Overlapping => null
    expect(calculateFreeTimeGap('11:00', '10:30')).toBeNull();

    // Missing times => null
    expect(calculateFreeTimeGap('', '11:00')).toBeNull();
    expect(calculateFreeTimeGap('10:00', undefined)).toBeNull();

    // Effective end time derived from startTime + durationMinutes
    expect(computeEffectiveEndTime('09:30', undefined, 45)).toBe('10:15');
  });

  it('should display scheduled children for selected date, detect free-time gap, and support manual Up/Down reordering', async () => {
    const spec = await loginActiveSpecialist(authService, dataService, 'سارة', 'تخاطب');

    // Pick a known Saturday: 2026-11-14 is Saturday
    const saturdayKey = '2026-11-14';
    expect(getDayNameFromDateKey(saturdayKey)).toBe('السبت');

    const c1 = dataService.addChild({
      name: 'الطفل الأول',
      age: 5,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: spec.id,
      scheduleDays: ['السبت'],
      defaultStartTime: '10:00',
      defaultEndTime: '10:45',
      sessionDurationMinutes: 45
    });

    const c2 = dataService.addChild({
      name: 'الطفل الثاني',
      age: 6,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: spec.id,
      scheduleDays: ['السبت'],
      defaultStartTime: '11:30',
      defaultEndTime: '12:15',
      sessionDurationMinutes: 45
    });

    // Different day child should NOT appear on Saturday
    dataService.addChild({
      name: 'طفل الأحد',
      age: 7,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: spec.id,
      scheduleDays: ['الأحد']
    });

    const fixture = TestBed.createComponent(AttendanceComponent);
    const comp = fixture.componentInstance;
    comp.selectDate(saturdayKey);

    expect(comp.dailyScheduleItems().map(i => i.name)).toEqual(['الطفل الأول', 'الطفل الثاني']);

    // Free-time gap between c1 (ends 10:45) and c2 (starts 11:30) = 45 min
    const gap = comp.getFreeTimeGapAfter(0);
    expect(gap).not.toBeNull();
    expect(gap?.durationMinutes).toBe(45);
    expect(comp.getFreeTimeGapAfter(1)).toBeNull();

    // Move c2 up manually
    comp.moveItem(comp.dailyScheduleItems()[1], 'up');
    expect(comp.dailyScheduleItems().map(i => i.name)).toEqual(['الطفل الثاني', 'الطفل الأول']);

    // Verify ChildrenComponent also reflects updated order and has NO attendance buttons
    const childFixture = TestBed.createComponent(ChildrenComponent);
    const childComp = childFixture.componentInstance;
    childComp.selectDayFilter('السبت');
    childFixture.detectChanges();

    expect(childComp.filteredChildren().map(c => c.id)).toEqual([c2.id, c1.id]);

    const childrenHtml = (childFixture.nativeElement as HTMLElement).textContent || '';
    expect(childrenHtml).not.toContain('حضور اليوم');
    expect((childFixture.nativeElement as HTMLElement).querySelector('.child-today-panel')).toBeNull();

    // Move c2 back down via ChildrenComponent and verify Days Log stays synced
    childComp.moveChild(c2, 'down');
    expect(childComp.filteredChildren().map(c => c.id)).toEqual([c1.id, c2.id]);
    expect(comp.dailyScheduleItems().map(i => i.name)).toEqual(['الطفل الأول', 'الطفل الثاني']);
  });

  it('should support adding an extra Cover child via Cover modal on a custom Cover date without adding to permanent children', async () => {
    const specA = dataService.addSpecialist('د. حسام', 'تخاطب', '');
    const specB = await loginActiveSpecialist(authService, dataService, 'أ. ندى', 'تنمية مهارات');

    // Specialist A has a cancelled session for their own child on 2026-12-05
    const childA = dataService.addChild({
      name: 'طفل حسام',
      age: 5,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: specA.id
    });
    dataService.recordAttendance(childA.id, specA.id, '2026-12-05', 'cancelled');

    // Specialist B covers childA on the same date: must NOT overwrite Specialist A's session
    dataService.recordAttendance(childA.id, specB.id, '2026-12-05', 'attended', 200, '', true, specA.name);
    expect(dataService.getSessionsForDate('2026-12-05').length).toBe(2);

    // Specialist B adds an extra Cover child via AttendanceComponent Cover modal on custom date 2026-12-08
    const fixture = TestBed.createComponent(AttendanceComponent);
    const comp = fixture.componentInstance;
    comp.openCoverModal();
    comp.setCoverMode('new-child');
    comp.coverDate.set('2026-12-08');
    comp.coverColleagueName.set('د. حسام');
    comp.coverNewName.set('ياسين زيادة');
    comp.coverNewAge.set(6);
    comp.coverNewDiagnosis.set('تخاطب');
    comp.coverNewGuardianName.set('وليد ياسين');
    comp.coverNewGuardianPhone.set('01055554444');
    comp.coverStartTime.set('14:00');
    comp.coverEndTime.set('14:45');
    comp.coverDurationMinutes.set(45);
    comp.coverStatus.set('absent'); // No Show = billable
    comp.saveCoverSession();

    // Must navigate to Cover date and display extra cover child there
    expect(comp.selectedDate()).toBe('2026-12-08');
    expect(comp.dailyScheduleItems().length).toBe(1);
    expect(comp.dailyScheduleItems()[0].name).toBe('ياسين زيادة');
    expect(comp.dailyScheduleItems()[0].isCover).toBe(true);
    expect(comp.dailyScheduleItems()[0].isExtraCoverChild).toBe(true);
    expect(comp.dailyScheduleItems()[0].coveredSpecialistName).toBe('د. حسام');

    // Must NOT be added to permanent children list (still only childA)
    expect(dataService.children().length).toBe(1);
    expect(dataService.children().some(c => c.name === 'ياسين زيادة')).toBe(false);

    // Undoing the extra Cover child session removes it completely from that day
    const coverSessionId = comp.dailyScheduleItems()[0].session!.id;
    comp.undoRecordedSession(coverSessionId);
    expect(comp.dailyScheduleItems().length).toBe(0);
  });

  it('should not render Today Sessions, Attendance Calendar, or Categorized Log inside DashboardComponent', () => {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const text = el.textContent || '';

    expect(text).not.toContain('جلسات اليوم');
    expect(text).not.toContain('التقويم والحضور');
    expect(text).not.toContain('تصنيف وسجل الجلسات');
    expect(el.querySelector('app-attendance')).toBeNull();
  });

  it('should toggle full English/Arabic language and flip document dir between RTL and LTR', () => {
    expect(langService.lang()).toBe('ar');
    expect(langService.dir()).toBe('rtl');
    expect(translateWeekDay('السبت', 'ar')).toBe('السبت');
    expect(formatLocalizedCurrency(300, 'ar')).toContain('ج.م');

    langService.toggleLanguage();
    expect(langService.lang()).toBe('en');
    expect(langService.dir()).toBe('ltr');
    expect(langService.t('nav.days')).toBe('Days Log');
    expect(translateWeekDay('السبت', 'en')).toBe('Saturday');
    expect(formatLocalizedCurrency(300, 'en')).toContain('EGP');

    langService.toggleLanguage();
    expect(langService.lang()).toBe('ar');
    expect(langService.dir()).toBe('rtl');
  });

  it('should prevent false overnight free-time gaps when a session crosses midnight', () => {
    // 23:30 + 45 min crosses midnight -> should not wrap back to 00:15 on same day
    expect(computeEffectiveEndTime('23:30', undefined, 45)).toBeUndefined();
    // Explicit overnight endTime (23:30 -> 00:15) followed by late evening 23:45 -> null
    expect(calculateFreeTimeGap('00:15', '23:45', '23:30')).toBeNull();
    // Same-day valid gap still works
    expect(calculateFreeTimeGap('10:45', '11:30', '10:00')).toEqual({
      startTime: '10:45',
      endTime: '11:30',
      durationMinutes: 45
    });
  });

  it('should reset stale fields when switching Cover child/mode, preserve coveredSpecialistId, and reject negative prices', async () => {
    const specA = dataService.addSpecialist('د. حسام', 'تخاطب', '');
    const specC = dataService.addSpecialist('أ. كريم', 'سلوك', '');
    const specB = await loginActiveSpecialist(authService, dataService, 'أ. ندى', 'تنمية مهارات');

    const childA = dataService.addChild({
      name: 'طفل أ',
      age: 6,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: specA.id,
      sessionPrice: 300,
      defaultStartTime: '10:00',
      defaultEndTime: '10:45',
      sessionDurationMinutes: 45
    });

    const childB = dataService.addChild({
      name: 'طفل ب',
      age: 5,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: specC.id
    });

    const fixture = TestBed.createComponent(AttendanceComponent);
    const comp = fixture.componentInstance;
    comp.openCoverModal();

    // Select childA -> populates childA's timing/price/owner
    comp.onCoverChildSelect(childA.id);
    expect(comp.coverPrice()).toBe(300);
    expect(comp.coverStartTime()).toBe('10:00');
    expect(comp.coverColleagueName()).toBe('د. حسام');

    // Switch to childB (which has no timing/price) -> must NOT leak childA's values
    comp.onCoverChildSelect(childB.id);
    expect(comp.coverPrice()).toBeNull();
    expect(comp.coverStartTime()).toBe('');
    expect(comp.coverEndTime()).toBe('');
    expect(comp.coverDurationMinutes()).toBeNull();
    expect(comp.coverColleagueName()).toBe('أ. كريم');

    // Negative price must be rejected
    comp.coverDate.set('2026-12-10');
    comp.coverPrice.set(-50);
    comp.saveCoverSession();
    expect(dataService.sessions().length).toBe(0);

    // Clear price and save valid Cover for childA -> should preserve childA's specialistId & price
    comp.onCoverChildSelect(childA.id);
    comp.coverDate.set('2026-12-10');
    comp.coverPrice.set(null);
    comp.saveCoverSession();

    const saved = dataService.getSessionsForDate('2026-12-10')[0];
    expect(saved).toBeDefined();
    expect(saved.coveredSpecialistId).toBe(specA.id);
    expect(saved.price).toBe(300);

    // Switching to new-child mode after selecting existing child must clear stale fields
    comp.openCoverModal();
    comp.onCoverChildSelect(childA.id);
    comp.setCoverMode('new-child');
    expect(comp.coverChildId()).toBe('');
    expect(comp.coverStartTime()).toBe('');
    expect(comp.coverColleagueName()).toBe('');
  });

  it('should restore previous snapshot even if session was deleted before clicking toast Undo, and scope removeAttendance by specialist', () => {
    const specA = dataService.addSpecialist('د. حسام', 'تخاطب', '');
    const specB = dataService.addSpecialist('أ. ندى', 'سلوك', '');
    const child = dataService.addChild({
      name: 'آدم',
      age: 5,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: specA.id
    });

    const s1 = dataService.recordAttendance(child.id, specA.id, '2026-12-11', 'cancelled');
    // Overwrite to attended -> captures previousSnapshot = { status: 'cancelled' }
    dataService.recordAttendance(child.id, specA.id, '2026-12-11', 'attended');
    const overwriteToast = [...toastService.toasts()].reverse().find(t => !!t.undoAction);
    expect(overwriteToast).toBeDefined();

    // Delete via card undoSession before clicking toast Undo
    dataService.undoSession(s1.id);
    expect(dataService.sessions().length).toBe(0);

    // Triggering overwrite toast Undo re-inserts the exact cancelled snapshot
    toastService.triggerUndo(overwriteToast!.id);
    expect(dataService.sessions().length).toBe(1);
    expect(dataService.sessions()[0].status).toBe('cancelled');

    // Specialist-scoped removeAttendance must not delete another specialist's session
    dataService.recordAttendance(child.id, specB.id, '2026-12-11', 'attended', 200, '', true, specA.name);
    expect(dataService.getSessionsForDate('2026-12-11').length).toBe(2);
    dataService.removeAttendance(child.id, '2026-12-11', specB.id);
    expect(dataService.getSessionsForDate('2026-12-11').length).toBe(1);
    expect(dataService.getSessionsForDate('2026-12-11')[0].specialistId).toBe(specA.id);
  });

  it('should not bake stale default price when pricing is disabled, and should scope FinanceComponent by selected month', async () => {
    const spec = await loginActiveSpecialist(authService, dataService, 'سارة', 'تخاطب');

    // Enable pricing, set default 200, then DISABLE pricing
    dataService.setPriceCalculationEnabled(true);
    dataService.setDefaultSessionPrice(200);
    dataService.setPriceCalculationEnabled(false);

    const child = dataService.addChild({
      name: 'مالك',
      age: 5,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: spec.id,
      scheduleDays: ['السبت']
    });

    const attFixture = TestBed.createComponent(AttendanceComponent);
    const attComp = attFixture.componentInstance;
    attComp.selectDate('2026-11-14'); // Saturday
    attComp.markItemAttendance(attComp.dailyScheduleItems()[0], 'attended');

    const sess = dataService.sessions()[0];
    expect(sess.price).toBe(0);
    expect(dataService.getSessionEffectivePrice(sess)).toBe(0);

    // Re-enable pricing with defaultSessionPrice = 0 and custom child price = 300
    dataService.setPriceCalculationEnabled(true);
    dataService.setDefaultSessionPrice(0);
    dataService.updateChild({ ...child, sessionPrice: 300 });
    dataService.recordAttendance(child.id, spec.id, '2026-10-10', 'attended', 150); // October
    dataService.recordAttendance(child.id, spec.id, '2026-11-21', 'cancelled', 300); // Non-billable Cancel

    // FinanceComponent scoped to 2026-11 should count ONLY November billable session (300), not October (150)
    const finFixture = TestBed.createComponent(FinanceComponent);
    finFixture.componentRef.setInput('selectedMonthKey', '2026-11');
    finFixture.detectChanges();
    const finComp = finFixture.componentInstance;
    expect(finComp.totalBillableCount()).toBe(1);
    expect(finComp.totalEarnings()).toBe(300);
    expect((finFixture.nativeElement as HTMLElement).textContent).toContain('300');

    // ChildrenComponent should sum actual historical session earnings (300 + 150 = 450) and show 0 for Cancel
    const childFixture = TestBed.createComponent(ChildrenComponent);
    const childComp = childFixture.componentInstance;
    expect(childComp.getChildTotalEarnings(child.id)).toBe(450);
    const cancelledSess = dataService.sessions().find(s => s.status === 'cancelled')!;
    expect(childComp.getSessionBillablePrice(cancelledSess)).toBe(0);
  });

  it('should handle cross-year month navigation and non-overlapping KPI child counts in DashboardComponent', async () => {
    const spec = await loginActiveSpecialist(authService, dataService, 'سارة', 'تخاطب');
    const child = dataService.addChild({
      name: 'يوسف',
      age: 6,
      diagnosis: '',
      guardianName: '',
      guardianPhone: '',
      specialistId: spec.id
    });
    // Even if specialist records cover on their own child, permanent + cover children must equal total
    dataService.recordAttendance(child.id, spec.id, '2026-12-15', 'attended', 200, '', true, 'د. أحمد');

    const fixture = TestBed.createComponent(DashboardComponent);
    const comp = fixture.componentInstance;
    comp.onYearSelect(2026);
    comp.onMonthSelect(11); // December 2026

    expect(comp.myChildren().length + comp.monthlyCoverChildrenCount()).toBe(
      comp.monthlyChildrenAnalytics().length
    );

    // Cross-year: Dec 2026 -> Jan 2027 -> Dec 2026
    comp.nextMonth();
    expect(comp.selectedYear()).toBe(2027);
    expect(comp.selectedMonth()).toBe(0);
    comp.prevMonth();
    expect(comp.selectedYear()).toBe(2026);
    expect(comp.selectedMonth()).toBe(11);
  });
});
