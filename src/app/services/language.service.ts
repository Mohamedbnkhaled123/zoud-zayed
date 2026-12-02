import { Injectable, signal, computed, effect, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export type AppLanguage = 'ar' | 'en';

const TRANSLATIONS: Record<AppLanguage, Record<string, string>> = {
  ar: {
    // Brand & Header
    'app.title': 'نظام زود | إدارة جلسات مراكز أطفال الاحتياجات الخاصة',
    'brand.main': 'مركز زود',
    'brand.sub': 'للرعاية والتأهيل',
    'header.langToggle': 'EN',
    'header.langToggleTitle': 'Switch to English',
    'header.lightMode': 'التحويل للوضع النهاري',
    'header.darkMode': 'التحويل للوضع الليلي',
    'header.adminRole': 'مدير المنظومة',
    'header.specialistRole': 'أخصائي',
    'header.logout': 'تسجيل الخروج',
    'header.login': 'تسجيل الدخول',
    'header.menu': 'القائمة',
    'header.adminChip': 'المدير',

    // Navigation Tabs
    'nav.days': 'سجل الأيام',
    'nav.children': 'الأطفال',
    'nav.dashboard': 'لوحة التحليل',
    'nav.adminSpecialists': 'إدارة الأخصائيين',

    // Common
    'common.all': 'الكل',
    'common.today': 'اليوم',
    'common.yesterday': 'أمس',
    'common.cancel': 'إلغاء',
    'common.save': 'حفظ',
    'common.add': 'إضافة',
    'common.edit': 'تعديل',
    'common.delete': 'حذف',
    'common.close': 'إغلاق',
    'common.details': 'التفاصيل',
    'common.yes': 'نعم',
    'common.no': 'لا',
    'common.search': 'بحث',
    'common.years': 'سنوات',
    'common.minutes': 'دقيقة',
    'common.currency': 'ج.م',
    'common.sessions': 'جلسات',
    'common.session': 'جلسة',
    'common.children': 'أطفال',
    'common.specialists': 'أخصائيين',
    'common.notes': 'ملاحظات',
    'common.notSpecified': 'غير محدد',
    'common.unknownChild': 'طفل غير معروف',
    'common.colleague': 'زميل',
    'common.moveUp': 'نقل لأعلى',
    'common.moveDown': 'نقل لأسفل',
    'common.undo': 'تراجع',
    'common.undoSession': 'تراجع عن الجلسة',
    'common.billable': 'محسوب',
    'common.unrecorded': 'لم يُسجل',

    // Statuses
    'status.attended': 'Attend',
    'status.cancelled': 'Cancel',
    'status.absent': 'No Show',
    'status.absentBillable': 'No Show • محسوب',
    'status.attendedDesc': 'Attend (تمت الجلسة)',
    'status.cancelledDesc': 'Cancel (اعتذار)',
    'status.absentDesc': 'No Show (لم يحضر • محسوب)',

    // Days Log (AttendanceComponent)
    'days.selectedDay': 'اليوم المحدد',
    'days.addCover': 'تغطية جلسة (Cover)',
    'days.totalScheduled': 'جدول اليوم',
    'days.recordedSessions': 'جلسات مسجلة',
    'days.billableSessions': 'جلسات محسوبة',
    'days.coverSessions': 'جلسات Cover',
    'days.scheduleTitle': 'جدول جلسات اليوم',
    'days.scheduledCount': '{count} أطفال في جدول {day}',
    'days.freeTimePrefix': 'وقت فاضي',
    'days.freeTimeRange': 'من {start} إلى {end}',
    'days.emptyNoAuth': 'سجّل الدخول لعرض جدول جلسات اليوم وتسجيل الحضور',
    'days.emptyNoChildren': 'لا يوجد أطفال مجدولون ليوم {day}',
    'days.emptyHint': 'يمكنك تحديد أيام حضور الأطفال من قسم الأطفال، أو تسجيل جلسة تغطية (Cover) لهذا اليوم',
    'days.unscheduledTitle': 'أطفال بدون أيام حضور محددة',
    'days.unscheduledHint': 'يمكنك تسجيل حضورهم هنا أو تعيين أيامهم من قسم الأطفال',
    'days.sessionPrice': 'سعر الجلسة',
    'days.coverTag': 'تغطية',
    'days.coverFor': 'تغطية عن: {name}',
    'days.extraCoverChild': 'طفل تغطية إضافي',
    'days.prevMonth': 'الشهر السابق',
    'days.nextMonth': 'الشهر القادم',
    'days.prevDay': 'اليوم السابق',
    'days.nextDay': 'اليوم التالي',

    // Cover Modal
    'cover.modalTag': 'تغطية Cover',
    'cover.modalTitle': 'تسجيل جلسة تغطية لزميل',
    'cover.modeExisting': 'طفل موجود',
    'cover.modeNewChild': 'إضافة طفل تغطية جديد',
    'cover.dateLabel': 'تاريخ الـ Cover *',
    'cover.selectChild': 'الطفل *',
    'cover.selectChildPlaceholder': 'اختر الطفل',
    'cover.colleagueLabel': 'اسم الأخصائي الغائب (الذي تمت تغطية جلسته)',
    'cover.colleaguePlaceholder': 'اسم الزميل الغائب',
    'cover.statusLabel': 'حالة الجلسة',
    'cover.timingLabel': 'توقيت ومدة جلسة التغطية',
    'cover.priceLabel': 'سعر جلسة التغطية (ج.م)',
    'cover.pricePlaceholder': 'السعر المستحق',
    'cover.notesLabel': 'ملاحظات التغطية',
    'cover.notesPlaceholder': 'مثال: تغطية جلسة تخاطب لغياب الزميل',
    'cover.saveBtn': 'حفظ جلسة التغطية',
    'cover.newChildNote': 'يظهر طفل التغطية في ذلك اليوم وفي التحليل الشهري كـ Cover فقط دون إضافته لقائمة أطفالك الدائمة',

    // Children Page
    'children.addChild': 'إضافة طفل',
    'children.enablePricing': 'حساب أسعار الجلسات',
    'children.allDiagnoses': 'جميع الحالات',
    'children.classifyByDay': 'تصنيف الأطفال حسب اليوم',
    'children.todayIs': 'اليوم',
    'children.countInDay': 'في يوم {day}',
    'children.emptyNone': 'لا يوجد أطفال مسجلون',
    'children.emptyForDay': 'لا يوجد أطفال مجدولون ليوم {day}',
    'children.emptyForDayDesc': 'يمكنك تحديد أيام الحضور عند إضافة أو تعديل الطفل، أو عرض كافة الأطفال المسجلين',
    'children.showAll': 'عرض جميع الأطفال ({count})',
    'children.emptySearch': 'لا توجد نتائج مطابقة للبحث',
    'children.guardian': 'ولي الأمر',
    'children.phone': 'هاتف التواصل',
    'children.scheduleDays': 'أيام الحضور',
    'children.sessionTiming': 'توقيت ومدة الجلسة',
    'children.specialist': 'الأخصائي',
    'children.billableCount': 'الجلسات المحسوبة',
    'children.sessionPrice': 'سعر الجلسة',
    'children.pricePlaceholder': 'السعر',
    'children.dueAmount': 'المستحق ({count})',
    'children.historyBtn': 'سجل الجلسات',
    'children.editModalTitle': 'تعديل بيانات الطفل',
    'children.addModalTitle': 'إضافة طفل',
    'children.nameLabel': 'اسم الطفل *',
    'children.namePlaceholder': 'الاسم',
    'children.ageLabel': 'العمر',
    'children.agePlaceholder': 'العمر',
    'children.diagnosisLabel': 'التشخيص',
    'children.diagnosisPlaceholder': 'التشخيص',
    'children.guardianLabel': 'ولي الأمر',
    'children.guardianPlaceholder': 'ولي الأمر',
    'children.phoneLabel': 'رقم الهاتف',
    'children.phonePlaceholder': 'رقم الهاتف',
    'children.weeklyDaysLabel': 'أيام حضور الطفل أسبوعياً',
    'children.timingSectionLabel': 'توقيت ومدة الجلسة',
    'children.startTime': 'بدء الجلسة',
    'children.endTime': 'انتهاء الجلسة',
    'children.durationMins': 'المدة (بالدقائق)',
    'children.durationPlaceholder': 'مثال: 45',
    'children.timingSummary': 'ملخص التوقيت',
    'children.notesPlaceholder': 'ملاحظات إضافية',
    'children.historyTitle': 'سجل الجلسات',
    'children.noSessions': 'لا توجد جلسات مسجلة',
    'children.colDate': 'تاريخ الجلسة',
    'children.colStatus': 'حالة الحضور',
    'children.colTiming': 'التوقيت والمدة',
    'children.colPrice': 'سعر الجلسة',
    'children.colNotes': 'ملاحظات',
    'children.confirmDelete': 'تأكيد حذف الطفل "{name}"؟',

    // Dashboard (Monthly Analytics)
    'dash.title': 'لوحة التحليل الشهري',
    'dash.monthLabel': 'الشهر',
    'dash.yearLabel': 'السنة',
    'dash.currentMonthBtn': 'الشهر الحالي',
    'dash.kpiChildren': 'أطفال الشهر',
    'dash.kpiChildrenSub': 'دائم: {permanent} • Cover: {cover}',
    'dash.kpiBillable': 'الجلسات المحسوبة',
    'dash.kpiBillableSub': 'Attend: {attend} • No Show: {noshow}',
    'dash.kpiRate': 'نسبة الحضور الشهرية',
    'dash.kpiRateSub': 'Cancel: {cancel} جلسة ملغاة',
    'dash.kpiEarnings': 'المستحقات الشهرية',
    'dash.kpiEarningsSub': 'شامل Attend و No Show و Cover',
    'dash.accountsBtn': 'إعدادات الحسابات',
    'dash.hideAccountsBtn': 'إخفاء إعدادات الحسابات',
    'dash.specialistsBtn': 'تحليل الأخصائيين',
    'dash.hideSpecialistsBtn': 'إخفاء تحليل الأخصائيين',
    'dash.childrenTableTitle': 'تحليل أطفال الشهر',
    'dash.childrenTableHint': 'انقر على أي طفل لعرض كامل بياناته وتفاصيل جلساته الشهرية',
    'dash.emptyMonth': 'لا يوجد أطفال أو جلسات مسجلة في {month} {year}',
    'dash.colChild': 'الطفل',
    'dash.colDiagnosis': 'التشخيص',
    'dash.colBillable': 'المحسوبة',
    'dash.colAttend': 'Attend',
    'dash.colNoShow': 'No Show',
    'dash.colCancel': 'Cancel',
    'dash.colCover': 'Cover',
    'dash.colTotal': 'المستحق',
    'dash.colSpecialist': 'الأخصائي',
    'dash.colSpecialty': 'التخصص',
    'dash.colAssignedChildren': 'الأطفال',
    'dash.colExecutedSessions': 'الجلسات المحسوبة',
    'dash.noSpecialists': 'لا يوجد أخصائيون مسجلون',

    // Child Monthly Detail Modal
    'detail.title': 'تفاصيل الطفل الشهرية',
    'detail.childInfo': 'بيانات الطفل',
    'detail.age': 'العمر',
    'detail.diagnosis': 'التشخيص',
    'detail.guardian': 'ولي الأمر',
    'detail.phone': 'الهاتف',
    'detail.scheduleDays': 'أيام الجدول',
    'detail.defaultTiming': 'التوقيت المعتاد',
    'detail.notes': 'ملاحظات',
    'detail.coverStatus': 'حالة التغطية (Cover)',
    'detail.isCoverYes': 'نعم — توجد جلسات Cover من أخصائي آخر',
    'detail.isCoverNo': 'لا — طفل مسجل بشكل أساسي بدون Cover في هذا الشهر',
    'detail.absentSpecialist': 'الأخصائي الغائب',
    'detail.totalWorked': 'إجمالي الجلسات المسجلة',
    'detail.billableWorked': 'الجلسات المحسوبة',
    'detail.attendedDays': 'أيام الحضور (Attend)',
    'detail.noshowDays': 'أيام لم يحضر — محسوب (No Show)',
    'detail.cancelledDays': 'أيام الإلغاء (Cancel)',
    'detail.noAttendDays': 'لا توجد جلسات حضور في هذا الشهر',
    'detail.noNoShowDays': 'لا توجد حالات No Show في هذا الشهر',
    'detail.noCancelDays': 'لا توجد جلسات ملغاة في هذا الشهر',
    'detail.monthlyDue': 'المستحق الشهري',

    // Finance
    'finance.title': 'إعدادات حساب الجلسات',
    'finance.enabled': 'مُفعّل',
    'finance.enable': 'تفعيل',
    'finance.priceLabel': 'سعر الجلسة الافتراضي (اختياري)',
    'finance.pricePlaceholder': 'اتركه فارغاً أو أدخل السعر',
    'finance.totalBillable': 'إجمالي الجلسات المحسوبة',
    'finance.billableSub': 'Attend + No Show',
    'finance.unitPrice': 'السعر الافتراضي للجلسة',
    'finance.totalAmount': 'إجمالي المستحقات',
    'finance.disabledTitle': 'حساب أسعار الجلسات غير مفعّل',

    // Admin Specialists
    'admin.restrictedTitle': 'صلاحية مقيدة',
    'admin.restrictedDesc': 'إضافة وإدارة الأخصائيين متاحة فقط لمدير المنظومة ({name})',
    'admin.title': 'الأخصائيون',
    'admin.addBtn': 'إضافة أخصائي',
    'admin.empty': 'لا يوجد أخصائيون مسجلون',
    'admin.account': 'الحساب',
    'admin.active': 'مفعّل',
    'admin.pendingPassword': 'بانتظار تعيين كلمة المرور',
    'admin.addedDate': 'تاريخ الإضافة',
    'admin.modalTitle': 'إضافة أخصائي',
    'admin.nameLabel': 'الاسم *',
    'admin.specialtyLabel': 'التخصص',
    'admin.phoneLabel': 'رقم الهاتف',
    'admin.confirmDelete': 'تأكيد حذف الأخصائي "{name}"؟',

    // Auth Modal
    'auth.title': 'تسجيل الدخول',
    'auth.currentAccount': 'الحساب الحالي',
    'auth.nameLabel': 'الاسم',
    'auth.passwordLabel': 'كلمة المرور',
    'auth.submitBtn': 'تسجيل الدخول',
    'auth.errName': 'يرجى إدخال الاسم',
    'auth.errPassword': 'يرجى إدخال كلمة المرور',
    'auth.errWrongPass': 'كلمة المرور غير صحيحة',
    'auth.errNotFound': 'الاسم غير مسجل في النظام',
    'auth.errSetupPass': 'يرجى تعيين كلمة المرور',

    // Footer
    'footer.portfolioTitle': 'معرض أعمال المهندس محمد خالد',
    'footer.copyPhoneTitle': 'اضغط لنسخ رقم الهاتف',
    'footer.copied': 'تم النسخ',
    'footer.copyright': '© 2026 مركز زود',

    // Toasts & Messages
    'toast.successTitle': 'تم بنجاح',
    'toast.errorTitle': 'تنبيه',
    'toast.infoTitle': 'معلومة',
    'toast.loginFirst': 'يرجى تسجيل الدخول أولاً',
    'toast.unauthorized': 'غير مصرح',
    'toast.specialistAdded': 'تمت إضافة الأخصائي ({name})',
    'toast.updated': 'تم التحديث',
    'toast.deleted': 'تم الحذف',
    'toast.childAdded': 'تمت إضافة الطفل ({name})',
    'toast.childrenAdded': 'تمت إضافة {count} أطفال',
    'toast.childNameRequired': 'يرجى كتابة اسم الطفل',
    'toast.coverChildRequired': 'يرجى اختيار الطفل أو إدخال اسم طفل التغطية',
    'toast.coverDateRequired': 'يرجى تحديد تاريخ الـ Cover',
    'toast.sessionRecordedAttend': 'تم تسجيل Attend للطفل "{name}"{cover} بتاريخ {date}',
    'toast.sessionRecordedCancel': 'تم تسجيل Cancel للطفل "{name}"{cover} بتاريخ {date}',
    'toast.sessionRecordedNoShow': 'تم تسجيل No Show (محسوب) للطفل "{name}"{cover} بتاريخ {date}',
    'toast.sessionUndone': 'تم التراجع عن الجلسة وإرجاع كافة الحسابات كما كانت',
    'toast.attendanceCleared': 'تم إلغاء تسجيل الحالة للطفل "{name}"',
    'toast.pricingEnabled': 'تم تفعيل حساب الجلسات',
    'toast.pricingDisabled': 'تم إيقاف حساب الجلسات',
    'toast.priceSaved': 'تم حفظ سعر الجلسة ({price})',
    'toast.priceCountOnly': 'تم حفظ الحساب بعدد الجلسات دون تحديد سعر',
    'toast.invalidPrice': 'يرجى إدخال سعر صالح غير سالب',
    'toast.welcome': 'مرحباً {name}',
    'toast.loggedIn': 'تم تسجيل الدخول',
    'toast.passwordSetLogin': 'تم حفظ كلمة المرور وتسجيل الدخول',
    'toast.loggedOut': 'تم تسجيل الخروج',
    'toast.phoneCopied': 'تم نسخ رقم الهاتف ({phone})',
    'toast.specNameRequired': 'يرجى إدخال اسم الأخصائي كاملاً',
    'toast.adminOnly': 'هذه الصلاحية متاحة لمدير المنظومة فقط'
  },
  en: {
    // Brand & Header
    'app.title': 'Zowad System | Special Needs Center Session Management',
    'brand.main': 'Zowad Center',
    'brand.sub': 'Care & Rehabilitation',
    'header.langToggle': 'عربي',
    'header.langToggleTitle': 'التبديل إلى العربية',
    'header.lightMode': 'Switch to light mode',
    'header.darkMode': 'Switch to dark mode',
    'header.adminRole': 'System Admin',
    'header.specialistRole': 'Specialist',
    'header.logout': 'Log out',
    'header.login': 'Log in',
    'header.menu': 'Menu',
    'header.adminChip': 'Admin',

    // Navigation Tabs
    'nav.days': 'Days Log',
    'nav.children': 'Children',
    'nav.dashboard': 'Analytics',
    'nav.adminSpecialists': 'Specialists',

    // Common
    'common.all': 'All',
    'common.today': 'Today',
    'common.yesterday': 'Yesterday',
    'common.cancel': 'Cancel',
    'common.save': 'Save',
    'common.add': 'Add',
    'common.edit': 'Edit',
    'common.delete': 'Delete',
    'common.close': 'Close',
    'common.details': 'Details',
    'common.yes': 'Yes',
    'common.no': 'No',
    'common.search': 'Search',
    'common.years': 'yrs',
    'common.minutes': 'min',
    'common.currency': 'EGP',
    'common.sessions': 'sessions',
    'common.session': 'session',
    'common.children': 'children',
    'common.specialists': 'specialists',
    'common.notes': 'Notes',
    'common.notSpecified': 'Not specified',
    'common.unknownChild': 'Unknown child',
    'common.colleague': 'Colleague',
    'common.moveUp': 'Move up',
    'common.moveDown': 'Move down',
    'common.undo': 'Undo',
    'common.undoSession': 'Undo session',
    'common.billable': 'Billable',
    'common.unrecorded': 'Not recorded',

    // Statuses
    'status.attended': 'Attend',
    'status.cancelled': 'Cancel',
    'status.absent': 'No Show',
    'status.absentBillable': 'No Show • Billable',
    'status.attendedDesc': 'Attend (Completed)',
    'status.cancelledDesc': 'Cancel (Excused)',
    'status.absentDesc': 'No Show (Billable)',

    // Days Log
    'days.selectedDay': 'Selected date',
    'days.addCover': 'Add Cover Session',
    'days.totalScheduled': 'Scheduled',
    'days.recordedSessions': 'Recorded',
    'days.billableSessions': 'Billable',
    'days.coverSessions': 'Cover sessions',
    'days.scheduleTitle': 'Daily Session Schedule',
    'days.scheduledCount': '{count} scheduled for {day}',
    'days.freeTimePrefix': 'Free time',
    'days.freeTimeRange': '{start} to {end}',
    'days.emptyNoAuth': 'Log in to view your daily schedule and record attendance',
    'days.emptyNoChildren': 'No children scheduled for {day}',
    'days.emptyHint': 'Assign weekly days in the Children section, or record a Cover session for this date',
    'days.unscheduledTitle': 'Children without assigned days',
    'days.unscheduledHint': 'Record attendance here or assign weekly days in the Children section',
    'days.sessionPrice': 'Session fee',
    'days.coverTag': 'Cover',
    'days.coverFor': 'Cover for: {name}',
    'days.extraCoverChild': 'Extra cover child',
    'days.prevMonth': 'Previous month',
    'days.nextMonth': 'Next month',
    'days.prevDay': 'Previous day',
    'days.nextDay': 'Next day',

    // Cover Modal
    'cover.modalTag': 'Cover',
    'cover.modalTitle': 'Record Colleague Cover Session',
    'cover.modeExisting': 'Existing child',
    'cover.modeNewChild': 'Add extra cover child',
    'cover.dateLabel': 'Cover Date *',
    'cover.selectChild': 'Child *',
    'cover.selectChildPlaceholder': 'Select a child',
    'cover.colleagueLabel': 'Absent specialist name',
    'cover.colleaguePlaceholder': 'Colleague name',
    'cover.statusLabel': 'Session status',
    'cover.timingLabel': 'Cover session timing & duration',
    'cover.priceLabel': 'Cover session price (EGP)',
    'cover.pricePlaceholder': 'Fee amount',
    'cover.notesLabel': 'Cover notes',
    'cover.notesPlaceholder': 'e.g. Speech session cover for absent colleague',
    'cover.saveBtn': 'Save cover session',
    'cover.newChildNote': 'Extra cover children appear on that day and in monthly analytics as Cover only, without being added to your permanent Children list',

    // Children Page
    'children.addChild': 'Add Child',
    'children.enablePricing': 'Calculate session fees',
    'children.allDiagnoses': 'All diagnoses',
    'children.classifyByDay': 'Filter children by day',
    'children.todayIs': 'Today',
    'children.countInDay': 'on {day}',
    'children.emptyNone': 'No children registered',
    'children.emptyForDay': 'No children scheduled for {day}',
    'children.emptyForDayDesc': 'Assign attendance days when adding or editing a child, or view all registered children',
    'children.showAll': 'Show all children ({count})',
    'children.emptySearch': 'No matching children found',
    'children.guardian': 'Guardian',
    'children.phone': 'Phone',
    'children.scheduleDays': 'Attendance days',
    'children.sessionTiming': 'Session timing & duration',
    'children.specialist': 'Specialist',
    'children.billableCount': 'Billable sessions',
    'children.sessionPrice': 'Session fee',
    'children.pricePlaceholder': 'Price',
    'children.dueAmount': 'Total due ({count})',
    'children.historyBtn': 'Session log',
    'children.editModalTitle': 'Edit Child Profile',
    'children.addModalTitle': 'Add Child',
    'children.nameLabel': 'Child name *',
    'children.namePlaceholder': 'Full name',
    'children.ageLabel': 'Age',
    'children.agePlaceholder': 'Age',
    'children.diagnosisLabel': 'Diagnosis',
    'children.diagnosisPlaceholder': 'Diagnosis',
    'children.guardianLabel': 'Guardian name',
    'children.guardianPlaceholder': 'Guardian',
    'children.phoneLabel': 'Phone number',
    'children.phonePlaceholder': 'Phone',
    'children.weeklyDaysLabel': 'Weekly attendance days',
    'children.timingSectionLabel': 'Session timing & duration',
    'children.startTime': 'Start time',
    'children.endTime': 'End time',
    'children.durationMins': 'Duration (min)',
    'children.durationPlaceholder': 'e.g. 45',
    'children.timingSummary': 'Timing summary',
    'children.notesPlaceholder': 'Additional notes',
    'children.historyTitle': 'Session Log',
    'children.noSessions': 'No sessions recorded',
    'children.colDate': 'Date',
    'children.colStatus': 'Status',
    'children.colTiming': 'Timing',
    'children.colPrice': 'Fee',
    'children.colNotes': 'Notes',
    'children.confirmDelete': 'Delete child "{name}"?',

    // Dashboard (Monthly Analytics)
    'dash.title': 'Monthly Analytics',
    'dash.monthLabel': 'Month',
    'dash.yearLabel': 'Year',
    'dash.currentMonthBtn': 'Current month',
    'dash.kpiChildren': 'Children this month',
    'dash.kpiChildrenSub': 'Regular: {permanent} • Cover: {cover}',
    'dash.kpiBillable': 'Billable sessions',
    'dash.kpiBillableSub': 'Attend: {attend} • No Show: {noshow}',
    'dash.kpiRate': 'Monthly attendance rate',
    'dash.kpiRateSub': 'Cancel: {cancel} cancelled',
    'dash.kpiEarnings': 'Monthly earnings',
    'dash.kpiEarningsSub': 'Includes Attend, No Show & Cover',
    'dash.accountsBtn': 'Billing settings',
    'dash.hideAccountsBtn': 'Hide billing settings',
    'dash.specialistsBtn': 'Specialists analysis',
    'dash.hideSpecialistsBtn': 'Hide specialists analysis',
    'dash.childrenTableTitle': 'Monthly Children Breakdown',
    'dash.childrenTableHint': 'Click any child row to view full profile and monthly session details',
    'dash.emptyMonth': 'No children or sessions recorded for {month} {year}',
    'dash.colChild': 'Child',
    'dash.colDiagnosis': 'Diagnosis',
    'dash.colBillable': 'Billable',
    'dash.colAttend': 'Attend',
    'dash.colNoShow': 'No Show',
    'dash.colCancel': 'Cancel',
    'dash.colCover': 'Cover',
    'dash.colTotal': 'Monthly total',
    'dash.colSpecialist': 'Specialist',
    'dash.colSpecialty': 'Specialty',
    'dash.colAssignedChildren': 'Children',
    'dash.colExecutedSessions': 'Billable sessions',
    'dash.noSpecialists': 'No specialists registered',

    // Child Monthly Detail Modal
    'detail.title': 'Monthly Child Details',
    'detail.childInfo': 'Child Information',
    'detail.age': 'Age',
    'detail.diagnosis': 'Diagnosis',
    'detail.guardian': 'Guardian',
    'detail.phone': 'Phone',
    'detail.scheduleDays': 'Schedule days',
    'detail.defaultTiming': 'Default timing',
    'detail.notes': 'Notes',
    'detail.coverStatus': 'Cover Status',
    'detail.isCoverYes': 'Yes — Covered from another specialist',
    'detail.isCoverNo': 'No — Regular assigned child (no Cover this month)',
    'detail.absentSpecialist': 'Absent specialist',
    'detail.totalWorked': 'Total recorded sessions',
    'detail.billableWorked': 'Billable sessions',
    'detail.attendedDays': 'Attended Days (Attend)',
    'detail.noshowDays': 'No Show Days — Billable',
    'detail.cancelledDays': 'Cancelled Days (Cancel)',
    'detail.noAttendDays': 'No attended sessions this month',
    'detail.noNoShowDays': 'No No Show sessions this month',
    'detail.noCancelDays': 'No cancelled sessions this month',
    'detail.monthlyDue': 'Monthly due',

    // Finance
    'finance.title': 'Session Billing Settings',
    'finance.enabled': 'Enabled',
    'finance.enable': 'Enable',
    'finance.priceLabel': 'Default session fee (optional)',
    'finance.pricePlaceholder': 'Leave blank or enter fee',
    'finance.totalBillable': 'Total billable sessions',
    'finance.billableSub': 'Attend + No Show',
    'finance.unitPrice': 'Default session fee',
    'finance.totalAmount': 'Total earnings',
    'finance.disabledTitle': 'Session fee calculation is disabled',

    // Admin Specialists
    'admin.restrictedTitle': 'Restricted Access',
    'admin.restrictedDesc': 'Specialist management is restricted to the system admin ({name})',
    'admin.title': 'Specialists',
    'admin.addBtn': 'Add Specialist',
    'admin.empty': 'No specialists registered',
    'admin.account': 'Account',
    'admin.active': 'Active',
    'admin.pendingPassword': 'Pending password setup',
    'admin.addedDate': 'Added on',
    'admin.modalTitle': 'Add Specialist',
    'admin.nameLabel': 'Full name *',
    'admin.specialtyLabel': 'Specialty',
    'admin.phoneLabel': 'Phone number',
    'admin.confirmDelete': 'Delete specialist "{name}"?',

    // Auth Modal
    'auth.title': 'Sign In',
    'auth.currentAccount': 'Current account',
    'auth.nameLabel': 'Name',
    'auth.passwordLabel': 'Password',
    'auth.submitBtn': 'Sign In',
    'auth.errName': 'Please enter your name',
    'auth.errPassword': 'Please enter your password',
    'auth.errWrongPass': 'Incorrect password',
    'auth.errNotFound': 'Name not found in the system',
    'auth.errSetupPass': 'Please set your password',

    // Footer
    'footer.portfolioTitle': 'Eng. Mohamed Khaled Portfolio',
    'footer.copyPhoneTitle': 'Click to copy phone number',
    'footer.copied': 'Copied',
    'footer.copyright': '© 2026 Zowad Center',

    // Toasts & Messages
    'toast.successTitle': 'Done',
    'toast.errorTitle': 'Notice',
    'toast.infoTitle': 'Info',
    'toast.loginFirst': 'Please log in first',
    'toast.unauthorized': 'Unauthorized',
    'toast.specialistAdded': 'Added specialist ({name})',
    'toast.updated': 'Updated',
    'toast.deleted': 'Deleted',
    'toast.childAdded': 'Added child ({name})',
    'toast.childrenAdded': 'Added {count} children',
    'toast.childNameRequired': 'Please enter the child name',
    'toast.coverChildRequired': 'Please select a child or enter the extra cover child name',
    'toast.coverDateRequired': 'Please choose the Cover date',
    'toast.sessionRecordedAttend': 'Recorded Attend for "{name}"{cover} on {date}',
    'toast.sessionRecordedCancel': 'Recorded Cancel for "{name}"{cover} on {date}',
    'toast.sessionRecordedNoShow': 'Recorded No Show (billable) for "{name}"{cover} on {date}',
    'toast.sessionUndone': 'Session undone and all calculations restored',
    'toast.attendanceCleared': 'Cleared session status for "{name}"',
    'toast.pricingEnabled': 'Session fee calculation enabled',
    'toast.pricingDisabled': 'Session fee calculation disabled',
    'toast.priceSaved': 'Saved session fee ({price})',
    'toast.priceCountOnly': 'Saved count-only mode without a fixed price',
    'toast.invalidPrice': 'Please enter a valid non-negative price',
    'toast.welcome': 'Welcome {name}',
    'toast.loggedIn': 'Signed in',
    'toast.passwordSetLogin': 'Password saved and signed in',
    'toast.loggedOut': 'Signed out',
    'toast.phoneCopied': 'Copied phone number ({phone})',
    'toast.specNameRequired': 'Please enter the specialist full name',
    'toast.adminOnly': 'This action is restricted to the system admin'
  }
};

@Injectable({
  providedIn: 'root'
})
export class LanguageService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly storageKey = 'zowad_lang_v1';

  readonly lang = signal<AppLanguage>('ar');
  readonly isArabic = computed(() => this.lang() === 'ar');
  readonly isEnglish = computed(() => this.lang() === 'en');
  readonly dir = computed<'rtl' | 'ltr'>(() => (this.lang() === 'ar' ? 'rtl' : 'ltr'));

  constructor() {
    if (isPlatformBrowser(this.platformId) && typeof window !== 'undefined') {
      try {
        const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(this.storageKey) : null;
        if (saved === 'en' || saved === 'ar') {
          this.lang.set(saved);
        }
      } catch {
        // Fallback to default Arabic
      }
    }

    this.applyDocumentDirection(this.lang());

    effect(() => {
      const current = this.lang();
      this.applyDocumentDirection(current);
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(this.storageKey, current);
        }
      } catch {
        // Ignore storage restrictions
      }
    });
  }

  toggleLanguage(): void {
    this.lang.update(l => (l === 'ar' ? 'en' : 'ar'));
  }

  setLanguage(language: AppLanguage): void {
    this.lang.set(language);
  }

  t(key: string, params?: Record<string, string | number>): string {
    const current = this.lang();
    let template = TRANSLATIONS[current][key] ?? TRANSLATIONS.ar[key] ?? key;
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        template = template.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
      }
    }
    return template;
  }

  private applyDocumentDirection(language: AppLanguage): void {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = language;
      document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
      document.title = TRANSLATIONS[language]['app.title'];
    }
  }
}
