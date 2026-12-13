// Shared types & UI tone maps for the admin panel — no mock data here.
// All data is fetched from the backend at runtime.

export type OrderStatus = "PENDING" | "CONFIRMED" | "SHIPPED" | "DELIVERED" | "CANCELLED";
export type PaymentMethod = "CASH" | "ONLINE" | "CREDIT";
export type DeliveryStatus = "PENDING_PICKUP" | "OUT_FOR_DELIVERY" | "DELIVERED" | "FAILED" | "RETURNED";

export interface Delivery {
  id: string;
  trackingId: string;
  customer: string;
  phone: string;
  address: string;
  product: string;
  quantity: number;
  courier: string;
  cost: number;
  codAmount: number;
  status: DeliveryStatus;
  eta: string;
  notes: string | null;
  createdAt: string;
}

export interface Order {
  id: string;
  customer: string;
  phone: string;
  address: string;
  product: string;
  quantity: number;
  amount: number;
  status: OrderStatus;
  /** Set once the order has been moved to the sales book. */
  saleId?: string | null;
  createdAt: string;
  email?: string | null;
  paymentMethod?: OrderPaymentMethod;
  paymentStatus?: OrderPaymentStatus;
  /** Fonepay transaction ID the customer entered. */
  paymentRef?: string | null;
  /** Whether a payment screenshot is stored; fetch it from /orders/:id/proof. */
  hasProof?: boolean;
  paymentVerifiedAt?: string | null;
  /** Where it came from: WEBSITE, or what staff picked (see _data/channels.ts). */
  channel?: string;
  /** The price as quoted. Null on orders from before Dec 2026. */
  unitPrice?: number | null;
  subtotal?: number | null;
  discount?: number | null;
  discountCode?: string | null;
  /** Null: not set (quoted on the call). 0: free. */
  deliveryFee?: number | null;
  freeDelivery?: boolean | null;
}

export type OrderPaymentMethod = "COD" | "FONEPAY";
export type OrderPaymentStatus = "NOT_REQUIRED" | "PENDING" | "VERIFIED" | "REJECTED";

export interface Sale {
  id: string;
  customer: string;
  phone: string | null;
  product: string;
  quantity: number;
  amount: number;
  paymentMethod: PaymentMethod;
  description: string | null;
  date: string;
  createdAt?: string;
  updatedAt?: string;
  createdByAdmin?: { name: string } | null;
  updatedByAdmin?: { name: string } | null;
  channel?: string | null;
  b2bClientId?: string | null;
  b2bClient?: { id: string; shopName: string; address?: string; phone?: string } | null;
  /** Collected so far on a credit sale. */
  collected?: number;
  /** Still to collect; 0 unless it's a credit sale. */
  owed?: number;
}

export interface CreditCollection {
  id: string;
  saleId: string;
  amount: number;
  method: "CASH" | "ONLINE";
  date: string;
  note: string | null;
}

export interface Expense {
  id: string;
  title: string;
  amount: number;
  category: string;
  description: string | null;
  date: string;
}

export interface UserRow {
  id: string;
  name: string;
  email: string;
  /** The owner (OWNER_EMAILS on the backend). */
  isOwner?: boolean;
  /** Removed from the team: no login; listed only in years with activity. */
  removed?: boolean;
  totalSales: number;
  totalSalesCount: number;
  totalExpenses: number;
  totalExpensesCount: number;
}

export interface DashboardStats {
  totalOrders: number;
  monthlyOrders: number;
  totalRevenue: number;
  monthlyRevenue: number;
  totalExpenses: number;
  monthlyExpenses: number;
  totalProfit: number;
  monthlyProfit: number;
  recentOrders: Order[];
  recentExpenses: Expense[];
  recentSales: Sale[];
  ordersByStatus: { status: OrderStatus; _count: { id: number } }[];
  monthlyChart: { month: string; revenue: number; expenses: number }[];
  totalSales: number;
  monthlySales: number;
  totalSalesCount: number;
  monthlySalesCount: number;
  cashInHand: number;
  moneyInBank: number;
  creditAmount: number;
  /** Credit collected this year, in cash or online. */
  creditCollected?: number;
  salesByChannel?: { channel: string | null; amount: number; count: number }[];
  salesByPaymentMethod: { paymentMethod: PaymentMethod; _sum: { amount: number | null }; _count: { id: number } }[];
}

// ── B2B clients — wholesale/retail shops we supply ────────────────
export type B2BType =
  | "RETAILER"
  | "WHOLESALER"
  | "DISTRIBUTOR"
  | "CAFE_RESTAURANT"
  | "SUPERMARKET"
  | "OTHER";

export interface B2BClient {
  id: string;
  shopName: string;
  contactPerson: string | null;
  phone: string;          // main contact number
  altPhone: string | null;
  email: string | null;
  type: B2BType;
  address: string;        // location, in words
  mapUrl: string | null;  // Google Maps link to the shop's pin
  notes: string | null;
  createdAt: string;
  // Lifetime totals, from the list endpoint.
  totalSales?: number;
  salesCount?: number;
  owed?: number;
  lastSaleAt?: string | null;
}

export interface LedgerEntry {
  kind: "sale" | "payment";
  date: string;
  id: string;
  details: string;
  method: string;
  charge: number;
  paid: number;
  balance: number;
  collectionIds?: string[];
}

export interface StockLine {
  product: string;
  since: string;
  added: number;
  sold: number;
  onHand: number;
  inOpenOrders: number;
  available: number;
  alertAt: number | null;
  low: boolean;
  lastEntryAt: string;
}

export interface StockEntry {
  id: string;
  product: string;
  quantity: number;
  kind: "PRODUCED" | "ADJUSTED";
  note: string | null;
  date: string;
  createdByName?: string | null;
}

export interface Customer {
  key: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  purchases: number;
  spent: number;
  packs: number;
  firstAt: string;
  lastAt: string;
  channels: string[];
  products: string[];
  shop: string | null;
}

export interface AuditLog {
  id: string;
  at: string;
  adminId: string | null;
  adminName: string | null;
  entity: string;
  entityId: string | null;
  action: string;
  summary: string;
  changes: Record<string, [unknown, unknown]> | null;
}

export interface Pulse {
  /** Pending, or a Fonepay payment to check: counted once. */
  ordersNeedingAction: number;
  pendingOrders: number;
  paymentsToVerify: number;
  newEnquiries: number;
  latestOrder: { id: string; createdAt: string; customer: string } | null;
  latestEnquiry: { id: string; createdAt: string; name: string } | null;
  lowStock: { product: string; available: number; alertAt: number | null }[];
}

export const B2B_TYPES: B2BType[] = [
  "RETAILER",
  "WHOLESALER",
  "DISTRIBUTOR",
  "CAFE_RESTAURANT",
  "SUPERMARKET",
  "OTHER",
];

export const B2B_TONES: Record<B2BType, { bg: string; text: string; dot: string; label: string }> = {
  RETAILER: { bg: "bg-sky-50", text: "text-sky-700", dot: "bg-sky-500", label: "Retailer" },
  WHOLESALER: { bg: "bg-violet-50", text: "text-violet-700", dot: "bg-violet-500", label: "Wholesaler" },
  DISTRIBUTOR: { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500", label: "Distributor" },
  CAFE_RESTAURANT: { bg: "bg-rose-50", text: "text-rose-700", dot: "bg-rose-500", label: "Café / Restaurant" },
  SUPERMARKET: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500", label: "Supermarket" },
  OTHER: { bg: "bg-slate-100", text: "text-slate-700", dot: "bg-slate-500", label: "Other" },
};

export const EXPENSE_CATEGORIES = [
  "Raw Materials",
  "Packaging",
  "Logistics",
  "Marketing",
  "Operations",
  "Labor",
  "Other",
];

export const STATUS_TONES: Record<OrderStatus, { bg: string; text: string; dot: string }> = {
  PENDING: { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500" },
  CONFIRMED: { bg: "bg-sky-50", text: "text-sky-700", dot: "bg-sky-500" },
  SHIPPED: { bg: "bg-violet-50", text: "text-violet-700", dot: "bg-violet-500" },
  DELIVERED: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  CANCELLED: { bg: "bg-rose-50", text: "text-rose-700", dot: "bg-rose-500" },
};

export const PAYMENT_TONES: Record<PaymentMethod, { bg: string; text: string; dot: string }> = {
  CASH: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  ONLINE: { bg: "bg-sky-50", text: "text-sky-700", dot: "bg-sky-500" },
  CREDIT: { bg: "bg-orange-50", text: "text-orange-700", dot: "bg-orange-500" },
};

export const DELIVERY_TONES: Record<DeliveryStatus, { bg: string; text: string; dot: string; label: string }> = {
  PENDING_PICKUP: { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500", label: "Pending Pickup" },
  OUT_FOR_DELIVERY: { bg: "bg-sky-50", text: "text-sky-700", dot: "bg-sky-500", label: "Out for Delivery" },
  DELIVERED: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500", label: "Delivered" },
  FAILED: { bg: "bg-rose-50", text: "text-rose-700", dot: "bg-rose-500", label: "Failed" },
  RETURNED: { bg: "bg-slate-100", text: "text-slate-700", dot: "bg-slate-500", label: "Returned" },
};

export const COURIERS = ["Pathao", "InDriver", "Aramex Nepal", "Janaki Cargo", "Daraz Logistics", "Local Rider"];

export const CATEGORY_COLORS: Record<string, string> = {
  "Raw Materials": "#B8763E",
  Packaging: "#E8A857",
  Logistics: "#4A5D3A",
  Marketing: "#C4623E",
  Operations: "#5A3B22",
  Labor: "#9A5F2E",
  Other: "#3D2817",
};

// ── Enquiries — storefront contact-form messages ──────────────────
export type EnquiryType = "B2C" | "B2B" | "GIFTING" | "PARTNERSHIP" | "OTHER";
export type EnquiryStatus = "NEW" | "READ" | "REPLIED" | "ARCHIVED";

export interface Enquiry {
  id: string;
  name: string;
  contact: string;        // email or phone the customer left
  type: EnquiryType;
  message: string;
  status: EnquiryStatus;
  createdAt: string;
  updatedAt?: string;
}

export const ENQUIRY_TYPES: EnquiryType[] = ["B2C", "B2B", "GIFTING", "PARTNERSHIP", "OTHER"];
export const ENQUIRY_STATUSES: EnquiryStatus[] = ["NEW", "READ", "REPLIED", "ARCHIVED"];

export const ENQUIRY_TYPE_TONES: Record<EnquiryType, { bg: string; text: string; dot: string; label: string }> = {
  B2C: { bg: "bg-sky-50", text: "text-sky-700", dot: "bg-sky-500", label: "Retail · B2C" },
  B2B: { bg: "bg-violet-50", text: "text-violet-700", dot: "bg-violet-500", label: "Wholesale · B2B" },
  GIFTING: { bg: "bg-rose-50", text: "text-rose-700", dot: "bg-rose-500", label: "Gifting" },
  PARTNERSHIP: { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500", label: "Partnership" },
  OTHER: { bg: "bg-slate-100", text: "text-slate-700", dot: "bg-slate-500", label: "Other" },
};

export const ENQUIRY_STATUS_TONES: Record<EnquiryStatus, { bg: string; text: string; dot: string }> = {
  NEW: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  READ: { bg: "bg-sky-50", text: "text-sky-700", dot: "bg-sky-500" },
  REPLIED: { bg: "bg-violet-50", text: "text-violet-700", dot: "bg-violet-500" },
  ARCHIVED: { bg: "bg-slate-100", text: "text-slate-600", dot: "bg-slate-400" },
};
