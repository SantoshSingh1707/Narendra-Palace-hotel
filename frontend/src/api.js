async function call(path, options) {
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || 'Request failed. Please try again.');
    error.status = response.status;
    throw error;
  }
  return data;
}

export const getVenues = () => call('/api/venues');
export const checkAvailability = params => call(`/api/availability?${new URLSearchParams(params)}`);
export const createBooking = payload => call('/api/bookings', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload) });
export const createAdminBooking = (passcode, payload) => call('/api/admin/bookings', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-admin-passcode': passcode },
  body: JSON.stringify(payload),
});
export const findBooking = code => call(`/api/bookings/${encodeURIComponent(code)}`);
export const cancelBooking = code => call(`/api/bookings/${encodeURIComponent(code)}/cancel`, {method:'PATCH'});
