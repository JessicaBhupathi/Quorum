
export type BuyerRequestStatus = 'pending' | 'accepted' | 'declined';

export interface BuyerRequest {
  id: string;
  dealerId: string;
  bidId?: string;
  buyerName: string;
  companyName: string;
  city: string;
  poolSize: 5 | 10 | 15 | 20;
  productName: string;
  modelName: string;
  quantity: number;
  targetUnitPrice: number;
  requiredBy: string;
  message: string;
  status: BuyerRequestStatus;
  createdAt: string;
  respondedAt: string | null;
}

export interface DealerNotification {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
  requestId?: string;
  bidId?: string;
}

const REQUESTS_PREFIX = 'quorum-dealer-buyer-requests';
const NOTIFICATIONS_PREFIX = 'quorum-dealer-notifications';

export function getRequestsKey(dealerId: string) {
  return `${REQUESTS_PREFIX}-${dealerId}`;
}

export function getNotificationsKey(dealerId: string) {
  return `${NOTIFICATIONS_PREFIX}-${dealerId}`;
}

function isBuyerRequest(value: unknown): value is BuyerRequest {
  if (!value || typeof value !== 'object') return false;

  const item = value as Record<string, unknown>;

  return (
    typeof item.id === 'string' &&
    typeof item.dealerId === 'string' &&
    (item.bidId === undefined || typeof item.bidId === 'string') &&
    typeof item.buyerName === 'string' &&
    typeof item.companyName === 'string' &&
    typeof item.city === 'string' &&
    typeof item.productName === 'string' &&
    typeof item.modelName === 'string' &&
    typeof item.quantity === 'number' &&
    typeof item.targetUnitPrice === 'number' &&
    typeof item.requiredBy === 'string' &&
    typeof item.message === 'string' &&
    (item.poolSize === 5 ||
      item.poolSize === 10 ||
      item.poolSize === 15 ||
      item.poolSize === 20) &&
    (item.status === 'pending' ||
      item.status === 'accepted' ||
      item.status === 'declined') &&
    typeof item.createdAt === 'string' &&
    (item.respondedAt === null || typeof item.respondedAt === 'string')
  );
}

function isNotification(value: unknown): value is DealerNotification {
  if (!value || typeof value !== 'object') return false;

  const item = value as Record<string, unknown>;

  return (
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    typeof item.message === 'string' &&
    typeof item.time === 'string' &&
    typeof item.read === 'boolean' &&
    (item.requestId === undefined || typeof item.requestId === 'string') &&
    (item.bidId === undefined || typeof item.bidId === 'string')
  );
}

export function getBuyerRequests(dealerId: string): BuyerRequest[] {
  try {
    const saved = localStorage.getItem(getRequestsKey(dealerId));
    if (!saved) return [];

    const parsed: unknown = JSON.parse(saved);

    return Array.isArray(parsed)
      ? parsed.filter(isBuyerRequest)
      : [];
  } catch {
    return [];
  }
}

export function saveBuyerRequests(
  dealerId: string,
  requests: BuyerRequest[],
): void {
  localStorage.setItem(getRequestsKey(dealerId), JSON.stringify(requests));
}

export function getDealerNotifications(
  dealerId: string,
): DealerNotification[] {
  try {
    const saved = localStorage.getItem(getNotificationsKey(dealerId));
    if (!saved) return [];

    const parsed: unknown = JSON.parse(saved);

    return Array.isArray(parsed)
      ? parsed.filter(isNotification)
      : [];
  } catch {
    return [];
  }
}

export function saveDealerNotifications(
  dealerId: string,
  notifications: DealerNotification[],
): void {
  localStorage.setItem(
    getNotificationsKey(dealerId),
    JSON.stringify(notifications),
  );
}

function createDemoRequests(dealerId: string): BuyerRequest[] {
  const now = Date.now();

  return [
    {
      id: 'REQ-DEMO-1001',
      dealerId,
      buyerName: 'Priya S.',
      companyName: 'Aster Technologies',
      city: 'Hyderabad',
      poolSize: 10,
      productName: 'Smartphone',
      modelName: 'Samsung Galaxy S Series',
      quantity: 3,
      targetUnitPrice: 52000,
      requiredBy: 'Within 7 days',
      message:
        'The buyer group is looking for three units. Please confirm whether you can fulfil this requirement.',
      status: 'pending',
      createdAt: new Date(now - 12 * 60 * 1000).toISOString(),
      respondedAt: null,
    },
    {
      id: 'REQ-DEMO-1002',
      dealerId,
      buyerName: 'Rahul K.',
      companyName: 'Northstar Solutions',
      city: 'Vijayawada',
      poolSize: 5,
      productName: 'Laptop',
      modelName: 'Business Laptop - 16 GB RAM',
      quantity: 2,
      targetUnitPrice: 65000,
      requiredBy: 'Within 10 days',
      message:
        'Two units are requested for this buyer group. Confirm availability before the buyer proceeds.',
      status: 'pending',
      createdAt: new Date(now - 45 * 60 * 1000).toISOString(),
      respondedAt: null,
    },
  ];
}

/**
 * Seeds the older unlinked demo requests once for this dealer.
 */
export function ensureDemoBuyerRequests(dealerId: string): void {
  let requests = getBuyerRequests(dealerId);

  if (requests.length === 0) {
    requests = createDemoRequests(dealerId);
    saveBuyerRequests(dealerId, requests);
  }

  const notifications = getDealerNotifications(dealerId);
  const existingRequestIds = new Set(
    notifications
      .map((item) => item.requestId)
      .filter((id): id is string => Boolean(id)),
  );

  const newNotifications: DealerNotification[] = requests
    .filter(
      (request) =>
        !existingRequestIds.has(request.id) &&
        request.status === 'pending',
    )
    .map((request) => ({
      id: `notification-${request.id}`,
      title: 'New buyer requirement',
      message: `${request.buyerName} needs ${request.quantity} ${request.productName} unit(s) for ${request.companyName}.`,
      time: request.createdAt,
      read: false,
      requestId: request.id,
      bidId: request.bidId,
    }));

  if (newNotifications.length > 0) {
    saveDealerNotifications(dealerId, [
      ...newNotifications,
      ...notifications,
    ]);
  }
}

/**
 * Creates one clearly identified sample buyer request for a particular bid.
 * Existing requests are preserved and never reassigned to another bid.
 */
export function ensureDemoBuyerRequestsForBid(
  dealerId: string,
  bid: {
    id: string;
    companyName: string;
    city: string;
    buyerCount: 5 | 10 | 15 | 20;
    productName: string;
    modelName: string;
    unitPrice: number;
  },
): BuyerRequest[] {
  const requests = getBuyerRequests(dealerId);

  const existing = requests.filter((request) => request.bidId === bid.id);

  if (existing.length > 0) {
    return existing;
  }

  const now = new Date().toISOString();

  const demoRequest: BuyerRequest = {
    id: `REQ-${bid.id}-DEMO`,
    dealerId,
    bidId: bid.id,
    buyerName: 'Sample Buyer',
    companyName: bid.companyName,
    city: bid.city,
    poolSize: bid.buyerCount,
    productName: bid.productName,
    modelName: bid.modelName,
    quantity: 1,
    targetUnitPrice: bid.unitPrice,
    requiredBy: 'Within 7 days',
    message:
      'This is a sample buyer request for testing this bid. It is not a real buyer submission.',
    status: 'pending',
    createdAt: now,
    respondedAt: null,
  };

  saveBuyerRequests(dealerId, [...requests, demoRequest]);

  const notifications = getDealerNotifications(dealerId);

  if (!notifications.some((item) => item.requestId === demoRequest.id)) {
    saveDealerNotifications(dealerId, [
      {
        id: `notification-${demoRequest.id}`,
        title: 'New demo buyer requirement',
        message: `Sample buyer requests ${demoRequest.quantity} ${demoRequest.productName} unit(s) for ${bid.companyName}.`,
        time: now,
        read: false,
        requestId: demoRequest.id,
        bidId: bid.id,
      },
      ...notifications,
    ]);
  }

  return [demoRequest];
}
