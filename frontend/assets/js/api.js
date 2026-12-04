import { API_BASE } from './config.js';
import { auth } from './state/auth.js';

export class ApiError extends Error {
  constructor(message, status = 0, field = null) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

async function request(path, { method = 'GET', body, asBlob = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = auth.token();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(API_BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError('Cannot reach the server. Is the backend running?');
  }

  if (asBlob && response.ok) return response.blob();
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    if (response.status === 401 && token) auth.clear(); // the saved login is no longer valid
    throw new ApiError(data.message || 'Something went wrong', response.status, data.field);
  }
  return data;
}

const get = (path) => request(path);
const send = (method) => (path, body = {}) => request(path, { method, body });
const post = send('POST');
const put = send('PUT');
const patch = send('PATCH');
const del = (path) => request(path, { method: 'DELETE' });

const memo = {}; // config and menu are loaded once per page view
const once = (key, loader) => (memo[key] ??= loader().catch((error) => { delete memo[key]; throw error; }));

export const api = {
  config: () => once('config', () => get('/api/config')),
  foods: () => once('foods', () => get('/api/foods').then((d) => d.foods)),
  refreshFoods: () => { delete memo.foods; return api.foods(); },
  reviews: (foodId) => get(`/api/foods/${foodId}/reviews`),
  saveReview: (foodId, body) => post(`/api/foods/${foodId}/reviews`, body),
  quote: (items, promoCode) => post('/api/cart/quote', { items, promo_code: promoCode }),
  chat: (message, context, history) => post('/api/chat', { message, context, history }),

  register: (body) => post('/api/register', body),
  login: (body) => post('/api/login', body),
  me: () => get('/api/me'),
  updateMe: (body) => put('/api/me', body),
  changePassword: (body) => post('/api/me/password', body),

  placeOrder: (body) => post('/api/orders', body),
  myOrders: () => get('/api/orders'),
  cancelOrder: (id) => post(`/api/orders/${id}/cancel`),

  admin: {
    overview: () => get('/api/admin/overview'),
    orders: (params = '') => get(`/api/admin/orders${params}`),
    setOrderStatus: (id, status) => patch(`/api/admin/orders/${id}/status`, { status }),
    deleteOrder: (id) => del(`/api/admin/orders/${id}`),
    foods: () => get('/api/admin/foods'),
    createFood: (body) => post('/api/admin/foods', body),
    updateFood: (id, body) => put(`/api/admin/foods/${id}`, body),
    deleteFood: (id) => del(`/api/admin/foods/${id}`),
    inventory: () => get('/api/admin/inventory'),
    adjustStock: (id, body) => post(`/api/admin/inventory/${id}/adjust`, body),
    movements: (id) => get(`/api/admin/inventory/${id}/movements`),
    report: (days) => get(`/api/admin/reports?days=${days}`),
    exportReport: (days) => request(`/api/admin/reports/export?days=${days}`, { asBlob: true }),
    reviews: () => get('/api/admin/reviews'),
    replyReview: (id, reply) => post(`/api/admin/reviews/${id}/reply`, { reply }),
    deleteReview: (id) => del(`/api/admin/reviews/${id}`),
    customers: () => get('/api/admin/customers'),
  },
};
