import { cookies } from "next/headers";

export const locales = ["id", "en", "jp"] as const;
export type Locale = (typeof locales)[number];

export const LOCALE_COOKIE = "bemore_lang";

export async function getLocale(): Promise<Locale> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(LOCALE_COOKIE)?.value;
  return (locales as readonly string[]).includes(raw ?? "")
    ? (raw as Locale)
    : "en";
}

const translations = {
  id: {
    "nav.dashboard": "Dasbor",
    "nav.reservations": "Reservasi",
    "nav.member": "Member",
    "nav.customers": "Pelanggan",
    "nav.members": "Anggota",
    "nav.trials": "Trial",
    "nav.memberReservations": "Reservasi Member",
    "nav.memberships": "Membership",
    "nav.staff": "Staf",
    "nav.sales": "Sales",
    "nav.reports": "Analisis",
    "nav.settings": "Setting",
    "nav.branches": "Cabang",
    "nav.kpi": "KPI",
    "nav.scheduling": "Penjadwalan",
    "nav.more": "Lainnya",

    "ui.role": "Peran",
    "ui.signOut": "Keluar",
    "ui.language": "Bahasa",

    "common.back": "Kembali",
    "common.cancel": "Batal",
    "common.search": "Cari",
    "common.name": "Nama",
    "common.apply": "Terapkan",
    "common.status": "Status",
    "common.created": "Dibuat",
    "common.notes": "Catatan",

    "table.invoice": "Invoice",
    "table.number": "Nomor",
    "table.issued": "Diterbitkan",
    "table.date": "Tanggal",
    "table.member": "Anggota",
    "table.branch": "Cabang",
    "table.package": "Paket",
    "table.amount": "Jumlah",
    "table.finalPrice": "Total",

    "page.dashboard.title": "Dasbor",
    "page.dashboard.desc": "Ringkasan bisnis & grafik (dari System Specification).",

    "page.members.title": "Anggota",
    "page.members.desc":
      "Daftar anggota dengan pencarian & filter. Termasuk akses ke assessment dan formulir cetak.",
    "page.memberNew.title": "Anggota Baru",
    "page.memberNew.desc":
      "Buat profil anggota dan simpan data konseling (CS/Admin).",
    "page.trials.title": "Trial Reservation",
    "page.trials.desc":
      "Catat booking trial (walk-in/WA), jadwalkan, dan tandai Trial Done.",
    "page.memberships.title": "Membership",
    "page.memberships.desc":
      "Kelola status member aktif, withdrawal, dan not renewed.",
    "page.assessments.title": "Riwayat Assessment",
    "page.assessments.desc":
      "Lihat semua assessment yang terhubung per anggota; cetak PDF akan ditambahkan.",

    "page.staff.title": "Staf",
    "page.staff.desc":
      "Daftar staf dengan pencarian. Admin dapat mengelola staf; Manajemen dapat melihat.",
    "page.staffNew.title": "Tambah Staf",
    "page.staffNew.desc":
      "Form input staf (identitas, kontak, legal, emergency, finance) sesuai System Specification.",
    "page.staffEdit.title": "Edit Staf",
    "page.staffEdit.desc": "Perbarui detail staf.",
    "page.staffDetail.desc": "Profil staf dan detail.",

    "page.sales.title": "Penjualan",
    "page.sales.desc": "Catat transaksi penjualan dan kelola invoice.",
    "page.salesNew.title": "Penjualan Baru",
    "page.salesNew.desc":
      "Pilih anggota, cabang, paket; terapkan diskon; sistem membuat nomor invoice + PDF.",
    "page.salesList.title": "Daftar Penjualan",
    "page.salesList.desc":
      "Tabel riwayat penjualan yang dapat difilter (sesuai System Specification).",
    "page.invoices.title": "Daftar Invoice",
    "page.invoices.desc": "Kelola invoice; lihat/unduh PDF invoice.",
    "page.sale.title": "Penjualan",
    "page.sale.desc": "Detail penjualan dan invoice (PDF TBD).",

    "page.reports.title": "Dasbor Analisis",
    "page.reports.desc":
      "Analitik read-only untuk Marketing & Manajemen; mencakup analisis anggota dan penjualan.",
    "page.reportMembers.title": "Analisis Anggota",
    "page.reportMembers.desc": "Placeholder analitik.",
    "page.reportSales.title": "Analisis Penjualan",
    "page.reportSales.desc": "Placeholder analitik.",

    "page.settings.title": "Pengaturan",
    "page.settings.desc":
      "Master data khusus Admin: cabang, paket & harga, user & role.",
    "page.packages.title": "Paket & Harga",
    "page.packages.desc": "Master data paket.",
    "page.promos.title": "Promo / Discount",
    "page.promos.desc": "Master data promo & diskon (Admin).",
    "page.users.title": "User & Role",
    "page.users.desc": "Administrasi kontrol akses.",

    "page.counselingEdit.title": "Edit Konseling",
    "page.counselingEdit.desc":
      "Perbarui profil anggota dan data konseling.",

    "page.branches.title": "Cabang",
    "page.branches.desc": "Daftar cabang. Admin dapat menambah cabang; Manajemen hanya dapat melihat.",
    "branches.add": "Tambah Cabang",
    "branches.namePlaceholder": "Nama cabang",
    "branches.empty": "Belum ada cabang.",
    "page.kpi.title": "Indikator Kinerja Utama",
    "page.kpi.desc": "Ringkasan KPI operasional, kontrak data, dan target performa.",
    "page.scheduling.title": "Penjadwalan",
    "page.scheduling.desc": "Roster operasional, kontrol konflik, dan pemetaan warna cabang.",

    "members.new": "Anggota Baru",
    "members.assessments": "Riwayat Assessment",
    "members.searchPlaceholder": "Cari berdasarkan nama",
    "members.empty": "Tidak ada anggota.",
    "members.backToList": "Kembali ke Anggota",

    "staff.add": "Tambah Staf",
    "staff.searchPlaceholder": "Cari nama, email, telepon, peran",
    "staff.empty": "Tidak ada staf.",

    "sales.new": "Penjualan Baru",
    "sales.list": "Daftar Penjualan",
    "sales.invoices": "Daftar Invoice",
    "sales.hubHint": "Buat penjualan, sistem akan membuat nomor invoice.",
    "sales.searchPlaceholder": "Cari anggota atau nomor invoice",
    "sales.empty": "Tidak ada penjualan.",

    "invoices.searchPlaceholder": "Cari nomor invoice atau anggota",
    "invoices.empty": "Tidak ada invoice.",

    "settings.branches": "Cabang",
    "settings.packages": "Paket & Harga",
    "settings.users": "User & Role",
  },
  en: {
    "nav.dashboard": "Dashboard",
    "nav.reservations": "Reservations",
    "nav.member": "Member",
    "nav.customers": "Customers",
    "nav.members": "Members",
    "nav.trials": "Trials",
    "nav.memberReservations": "Member Reservations",
    "nav.memberships": "Membership",
    "nav.staff": "Staff",
    "nav.sales": "Sales",
    "nav.reports": "Analysis",
    "nav.settings": "Setting",
    "nav.branches": "Branches",
    "nav.kpi": "KPI",
    "nav.scheduling": "Scheduling",
    "nav.more": "More",

    "ui.role": "Role",
    "ui.signOut": "Sign out",
    "ui.language": "Language",

    "common.back": "Back",
    "common.cancel": "Cancel",
    "common.search": "Search",
    "common.name": "Name",
    "common.apply": "Apply",
    "common.status": "Status",
    "common.created": "Created",
    "common.notes": "Notes",

    "table.invoice": "Invoice",
    "table.number": "Number",
    "table.issued": "Issued",
    "table.date": "Date",
    "table.member": "Member",
    "table.branch": "Branch",
    "table.package": "Package",
    "table.amount": "Amount",
    "table.finalPrice": "Final Price",

    "page.dashboard.title": "Dashboard",
    "page.dashboard.desc": "Business summary & charts (from System Specification).",

    "page.members.title": "Members",
    "page.members.desc":
      "Member list with search & filter. Includes access to assessments and print forms.",
    "page.memberNew.title": "New Member",
    "page.memberNew.desc":
      "Create member profile and store counseling data (CS/Admin).",
    "page.trials.title": "Trial Reservations",
    "page.trials.desc":
      "Record trial bookings (walk-in/WhatsApp), schedule, and mark Trial Done.",
    "page.memberships.title": "Membership",
    "page.memberships.desc": "Manage active members, withdrawals, and not-renewed.",
    "page.assessments.title": "Assessment History",
    "page.assessments.desc":
      "View all assessments linked per member; printing to PDF will be added.",

    "page.staff.title": "Staff",
    "page.staff.desc": "Staff list with search. Admin can manage staff; Management can view.",
    "page.staffNew.title": "Add Staff",
    "page.staffNew.desc":
      "Staff input form (identity, contact, legal, emergency, finance) per System Specification.",
    "page.staffEdit.title": "Edit Staff",
    "page.staffEdit.desc": "Update staff details.",
    "page.staffDetail.desc": "Staff profile and details.",

    "page.sales.title": "Sales",
    "page.sales.desc": "Record sales transactions and manage invoices.",
    "page.salesNew.title": "New Sale",
    "page.salesNew.desc":
      "Select member, branch, package; apply discount; system generates invoice number + PDF.",
    "page.salesList.title": "Sales List",
    "page.salesList.desc":
      "Filterable sales history table (per System Specification).",
    "page.invoices.title": "Invoice List",
    "page.invoices.desc": "Manage invoices; view/download invoice PDF.",
    "page.sale.title": "Sale",
    "page.sale.desc": "Sale details and invoice (PDF TBD).",

    "page.reports.title": "Analysis Dashboard",
    "page.reports.desc":
      "Read-only analytics for Marketing & Management; includes customer and sales analysis.",
    "page.reportMembers.title": "Customer Analysis",
    "page.reportMembers.desc": "Analytics placeholder.",
    "page.reportSales.title": "Sales Analysis",
    "page.reportSales.desc": "Analytics placeholder.",

    "page.settings.title": "Settings",
    "page.settings.desc":
      "Admin-only master data: branch, package & price, user & role.",
    "page.packages.title": "Package & Price",
    "page.packages.desc": "Package master data.",
    "page.promos.title": "Promo / Discount",
    "page.promos.desc": "Promo & discount master data (Admin).",
    "page.users.title": "User & Role",
    "page.users.desc": "Access control administration.",

    "page.counselingEdit.title": "Edit Counseling",
    "page.counselingEdit.desc":
      "Update member profile and counseling data.",

    "page.branches.title": "Branches",
    "page.branches.desc": "Branch list. Admin can add branches; Management can view only.",
    "branches.add": "Add Branch",
    "branches.namePlaceholder": "Branch name",
    "branches.empty": "No branches yet.",
    "page.kpi.title": "KPI",
    "page.kpi.desc": "Operational KPI overview, data contract, and targets.",
    "page.scheduling.title": "Scheduling",
    "page.scheduling.desc": "Operational roster, conflict controls, and branch color mapping.",

    "members.new": "New Member",
    "members.assessments": "Assessment History",
    "members.searchPlaceholder": "Search by name",
    "members.empty": "No members found.",
    "members.backToList": "Back to Members",

    "staff.add": "Add Staff",
    "staff.searchPlaceholder": "Search by name, email, phone, role",
    "staff.empty": "No staff found.",

    "sales.new": "New Sale",
    "sales.list": "Sales List",
    "sales.invoices": "Invoice List",
    "sales.hubHint": "Create sales and the system will generate invoice numbers.",
    "sales.searchPlaceholder": "Search member or invoice number",
    "sales.empty": "No sales found.",

    "invoices.searchPlaceholder": "Search invoice number or member",
    "invoices.empty": "No invoices found.",

    "settings.branches": "Branches",
    "settings.packages": "Package & Price",
    "settings.users": "User & Role",
  },
  jp: {
    "nav.dashboard": "ダッシュボード",
    "nav.reservations": "予約",
    "nav.member": "会員",
    "nav.customers": "顧客",
    "nav.members": "会員一覧",
    "nav.trials": "体験予約",
    "nav.memberReservations": "会員予約",
    "nav.memberships": "会員ステータス",
    "nav.staff": "スタッフ",
    "nav.sales": "販売",
    "nav.reports": "分析",
    "nav.settings": "Setting",
    "nav.branches": "支店",
    "nav.kpi": "KPI",
    "nav.scheduling": "スケジュール",
    "nav.more": "その他",

    "ui.role": "役割",
    "ui.signOut": "サインアウト",
    "ui.language": "言語",

    "common.back": "戻る",
    "common.cancel": "キャンセル",
    "common.search": "検索",
    "common.name": "名前",
    "common.apply": "適用",
    "common.status": "ステータス",
    "common.created": "作成日",
    "common.notes": "メモ",

    "table.invoice": "請求書",
    "table.number": "番号",
    "table.issued": "発行日",
    "table.date": "日付",
    "table.member": "会員",
    "table.branch": "支店",
    "table.package": "プラン",
    "table.amount": "金額",
    "table.finalPrice": "合計",

    "page.dashboard.title": "ダッシュボード",
    "page.dashboard.desc": "事業サマリーとチャート（仕様書より）。",

    "page.members.title": "会員",
    "page.members.desc":
      "会員一覧（検索・フィルター）。アセスメントや印刷フォームにアクセス可能。",
    "page.memberNew.title": "会員登録",
    "page.memberNew.desc":
      "会員プロフィール作成とカウンセリングデータ保存（CS/管理者）。",
    "page.trials.title": "体験予約",
    "page.trials.desc":
      "体験予約（来店/WhatsApp）を記録し、日程設定とTrial Doneの管理を行います。",
    "page.memberships.title": "会員ステータス",
    "page.memberships.desc": "会員の有効/退会/更新なしを管理します。",
    "page.assessments.title": "アセスメント履歴",
    "page.assessments.desc":
      "会員ごとのアセスメント一覧。PDF 印刷は追加予定。",

    "page.staff.title": "スタッフ",
    "page.staff.desc":
      "スタッフ一覧（検索）。管理者は管理可能、マネジメントは閲覧のみ。",
    "page.staffNew.title": "スタッフ追加",
    "page.staffNew.desc":
      "スタッフ入力フォーム（仕様書に準拠）。",
    "page.staffEdit.title": "スタッフ編集",
    "page.staffEdit.desc": "スタッフ詳細を更新。",
    "page.staffDetail.desc": "スタッフプロフィールと詳細。",

    "page.sales.title": "販売",
    "page.sales.desc": "販売取引の記録と請求書の管理。",
    "page.salesNew.title": "新規販売",
    "page.salesNew.desc":
      "会員・支店・プランを選択し割引適用。請求書番号 + PDF を生成。",
    "page.salesList.title": "販売一覧",
    "page.salesList.desc": "販売履歴テーブル（フィルター可能）。",
    "page.invoices.title": "請求書一覧",
    "page.invoices.desc": "請求書を管理し、PDF を表示/ダウンロード。",
    "page.sale.title": "販売",
    "page.sale.desc": "販売詳細と請求書（PDF TBD）。",

    "page.reports.title": "分析ダッシュボード",
    "page.reports.desc":
      "マーケティング/マネジメント向け閲覧専用の分析（顧客・販売）。",
    "page.reportMembers.title": "顧客分析",
    "page.reportMembers.desc": "分析プレースホルダー。",
    "page.reportSales.title": "販売分析",
    "page.reportSales.desc": "分析プレースホルダー。",

    "page.settings.title": "設定",
    "page.settings.desc": "管理者専用マスタ：支店、プラン/価格、ユーザー/役割。",
    "page.packages.title": "プランと価格",
    "page.packages.desc": "プランのマスタデータ。",
    "page.promos.title": "プロモ / 割引",
    "page.promos.desc": "プロモ・割引のマスターデータ（管理者）。",
    "page.users.title": "ユーザーと役割",
    "page.users.desc": "アクセス制御の管理。",

    "page.counselingEdit.title": "カウンセリング編集",
    "page.counselingEdit.desc": "会員プロフィールとカウンセリングデータを更新。",

    "page.branches.title": "支店",
    "page.branches.desc": "支店一覧。管理者は追加可能、マネジメントは閲覧のみ。",
    "branches.add": "支店を追加",
    "branches.namePlaceholder": "支店名",
    "branches.empty": "支店がありません。",
    "page.kpi.title": "KPI",
    "page.kpi.desc": "運営KPIの概要、データ契約、目標値のまとめ。",
    "page.scheduling.title": "スケジュール",
    "page.scheduling.desc": "運営ロスター、競合管理、拠点カラーのマッピング。",

    "members.new": "会員登録",
    "members.assessments": "アセスメント履歴",
    "members.searchPlaceholder": "名前で検索",
    "members.empty": "会員が見つかりません。",
    "members.backToList": "会員一覧に戻る",

    "staff.add": "スタッフ追加",
    "staff.searchPlaceholder": "名前、メール、電話、役割で検索",
    "staff.empty": "スタッフが見つかりません。",

    "sales.new": "新規販売",
    "sales.list": "販売一覧",
    "sales.invoices": "請求書一覧",
    "sales.hubHint": "販売を作成すると請求書番号が生成されます。",
    "sales.searchPlaceholder": "会員または請求書番号で検索",
    "sales.empty": "販売が見つかりません。",

    "invoices.searchPlaceholder": "請求書番号または会員で検索",
    "invoices.empty": "請求書が見つかりません。",

    "settings.branches": "支店",
    "settings.packages": "プランと価格",
    "settings.users": "ユーザーと役割",
  },
} as const;

type I18nDict = typeof translations.en;
export type I18nKey = keyof I18nDict;

export function t(locale: Locale, key: I18nKey): string {
  return translations[locale][key];
}
