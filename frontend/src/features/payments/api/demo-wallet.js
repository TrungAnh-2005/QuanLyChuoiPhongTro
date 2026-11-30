export function createDemoWallet(storage, tenantId) {
  const key = `rental_demo_wallet_v1:${tenantId}`;
  const read = () => JSON.parse(storage.getItem(key) ?? '[]');
  const write = entries => storage.setItem(key, JSON.stringify(entries));

  return {
    summary() {
      const topUps = read();
      const balance = topUps.reduce((total, entry) => total + (entry.status === 'CONFIRMED' ? entry.amount : 0), 0);
      return { balance, topUpAvailable: true, topUps };
    },

    create(amount) {
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      const entry = { id, amount, reference: `THU-${id.toUpperCase()}`, status: 'PENDING', createdAt: new Date().toISOString() };
      write([entry, ...read()]);
      return entry;
    },

    check(id) {
      const entries = read();
      const entry = entries.find(row => row.id === id);
      if (!entry) throw new Error('Không tìm thấy yêu cầu nạp thử.');
      if (entry.status === 'CONFIRMED') return entry;

      const confirmed = { ...entry, status: 'CONFIRMED', confirmedAt: new Date().toISOString() };
      write(entries.map(row => row.id === id ? confirmed : row));
      return confirmed;
    },
  };
}
