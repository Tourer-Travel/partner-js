export type Currency = 'TRY' | 'EUR' | 'USD' | 'GBP' | 'CHF' | 'RUB';
export type TransferType = 'oneway' | 'roundtrip';
export type Language = 'tr' | 'en' | 'de' | 'fr' | 'es' | 'ru';
export type Extras = Record<string, number>;

export interface SearchParams {
  from_lat: number;
  from_lng: number;
  to_lat: number;
  to_lng: number;
  date: string;
  time: string;
  passengers: number;
  currency?: Currency;
  transfer_type?: TransferType;
  language?: Language;
}

export interface QuoteParams {
  from_lat: number;
  from_lng: number;
  to_lat: number;
  to_lng: number;
  date?: string;
  vehicle_id?: number;
  currency?: Currency;
  transfer_type?: TransferType;
  return_date?: string;
  return_time?: string;
  language?: Language;
}

export interface MinAdvanceParams {
  from_lat: number;
  from_lng: number;
  to_lat: number;
  to_lng: number;
}

export interface CheckoutParams {
  vehicle_id: number;
  from_lat: number;
  from_lng: number;
  to_lat: number;
  to_lng: number;
  from_name: string;
  to_name: string;
  date: string;
  time: string;
  passengers: number;
  transfer_type?: TransferType;
  return_date?: string;
  return_time?: string;
  currency?: Currency;
  language?: Language;
  return_url?: string;
  cancel_url?: string;
  extras?: Extras;
  partner_ref?: string;
  final_customer_price?: number;
}

export interface PaymentCustomer {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  city?: string;
  country?: string;
  zip_code?: string;
  address?: string;
}

export interface PaymentCard {
  holder: string;
  number: string;
  expire_month: string;
  expire_year: string;
  cvv: string;
  installment?: number;
}

export interface PaymentPassenger {
  passenger_count?: number;
  flight_number?: string;
  flight_no?: string;
  airline?: string;
  special_requirements?: string;
  return_special_requirements?: string;
  [key: string]: unknown;
}

export interface PaymentParams {
  order_token: string;
  payment_method: 'cash' | 'card' | 'external';
  customer: PaymentCustomer;
  card?: PaymentCard;
  passenger?: PaymentPassenger;
  extras?: Extras;
}

export interface UpdateBookingParams {
  booking_id: string;
  customer?: { name?: string; email?: string; phone?: string };
  arrival_flight_number?: string | null;
  arrival_airline?: string | null;
  departure_flight_number?: string | null;
  departure_airline?: string | null;
  return_arrival_flight_number?: string | null;
  return_arrival_airline?: string | null;
  return_departure_flight_number?: string | null;
  return_departure_airline?: string | null;
  outbound_note?: string | null;
  return_note?: string | null;
  comments?: string | null;
  passenger_data?: Record<string, unknown> | null;
}

export interface ExtraService {
  key: string;
  name: string;
  spec: string;
  unit_price: number;
  currency: string;
  unit_price_try: number;
  max_quantity: number;
  markup_applied: boolean;
  image: string | null;
}

export interface Vehicle {
  vehicle_id: number;
  name: string;
  class_key: string;
  capacity: number;
  luggage: number;
  image: string | null;
  features: string[];
  models: string[];
}

export interface CancellationPolicy {
  free_cancellation: boolean;
  free_cancellation_hours: number;
  refundable: boolean;
  text: string;
}

export interface SearchVehicle extends Vehicle {
  partner_price: number;
  display_price: number;
  currency: string;
  cancellation_policy: CancellationPolicy;
}

export interface PricingInfo {
  timestamp: string;
  cache_ttl_sec: number;
  signature: string;
}

export interface SearchData {
  vehicles: SearchVehicle[];
  count: number;
  extra_services: ExtraService[];
  distance_km: number;
  currency: string;
  transfer_type: string;
  toll_fee: number;
  duration_minutes?: number;
  min_advance_hours?: number;
  blocked_reason?: string;
  price_version: number;
  pricing: PricingInfo;
  sandbox?: boolean;
}

export interface QuoteItem {
  vehicle_id: number;
  name: string;
  class_key: string;
  capacity: number;
  partner_price: number;
  display_price: number;
  currency: string;
}

export interface QuoteData {
  quotes: QuoteItem[];
  count: number;
  extra_services: ExtraService[];
  distance_km: number;
  currency: string;
  transfer_type: string;
  toll_fee: number;
  estimate?: boolean;
  price_version: number;
  pricing: PricingInfo;
  sandbox?: boolean;
}

export interface VehiclesData {
  vehicles: Vehicle[];
  count: number;
  sandbox?: boolean;
}

export interface MinAdvanceData {
  min_advance_hours: number;
}

export interface PriceSummary {
  total_price: number;
  vehicle_price: number;
  extras_total: number;
  display_amount: number;
  display_vehicle_price: number;
  display_extras_total: number;
  display_currency: string;
  currency: string;
}

export interface CheckoutData {
  checkout_url: string | null;
  order_token: string;
  expires_at: string;
  price_summary: PriceSummary;
  extras?: Extras;
}

export interface PaymentData {
  status: 'confirmed' | 'paid' | 'pending';
  booking_id: string;
  short_code: string | null;
  payment_method: string;
  amount: number;
  currency: string;
  requires_3ds?: boolean;
  threeds_html?: string;
  partner_price?: number;
  partner_price_currency?: string;
  extras_total?: number;
  amount_owed?: number;
  sandbox?: boolean;
  message?: string;
}

export interface LegDriver {
  assigned: boolean;
  name?: string;
  phone?: string;
  plate?: string;
  vehicle?: string;
}

export type OrderStatus =
  | 'pending'
  | 'processing'
  | 'paid'
  | 'confirmed'
  | 'failed'
  | 'expired'
  | 'cancelled'
  | 'refunded';

export interface OrderStatusData {
  order_token: string;
  partner_ref: string | null;
  status: OrderStatus;
  booking_id: string | null;
  short_code: string | null;
  vehicle_name: string;
  from: string;
  to: string;
  pickup_date: string;
  return_date: string | null;
  transfer_type: string;
  passengers: number;
  extras?: Extras;
  price: {
    base_price: number;
    markup_rate: number;
    total_price: number;
    commission_amount: number;
    display_amount: number;
    display_currency: string;
    currency: string;
  };
  driver?: { outbound?: LegDriver; return?: LegDriver };
  paid_at: string | null;
  expires_at: string;
  created_at: string;
}

export interface UpdateBookingData {
  booking_id: string;
  short_code: string | null;
  updated: string[];
  no_op?: boolean;
}

export interface RefundInfo {
  refunded: boolean;
  amount: number | null;
  currency: string | null;
  message: string | null;
}

export interface CancelData {
  order_token: string;
  booking_id: string | null;
  short_code: string | null;
  status: 'cancelled' | 'refunded';
  reason: string;
  refund?: RefundInfo;
}

export interface WebhookDriverInfo {
  name: string;
  phone: string;
  plate: string;
  vehicle: string;
}

export interface WebhookBase {
  event: string;
  order_token: string;
  partner_ref: string | null;
  booking_id: string | null;
  timestamp: string;
}

export interface WebhookPayment extends WebhookBase {
  short_code: string | null;
  amount: number;
  currency: string;
  status: string;
  error_code?: string;
  sandbox?: boolean;
}

export interface WebhookOrderCancelled extends WebhookPayment {
  reason: string;
  cancelled_by: 'partner' | 'partner_panel' | 'admin';
  refund_status?: 'completed';
}

export interface WebhookBookingUpdated extends WebhookBase {
  short_code: string | null;
  updated: string[];
}

export interface WebhookDriver extends WebhookBase {
  leg: 'outbound' | 'return';
  driver: WebhookDriverInfo | null;
}

export interface WebhookPricingChanged {
  event: 'pricing.changed';
  price_version: number;
  message: string;
  timestamp: string;
}
