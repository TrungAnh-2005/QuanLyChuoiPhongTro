// Commands consume current state through the app's composition boundary.
export function createMaintenanceCommands({ request, room, tenantId }) {
  return {
createTicket: input => request('post', '/maintenance', { roomId: input.roomId || room(input.room).id, ...(input.blocksRental ? {} : { tenantId: tenantId(input) }), category: input.category || 'OTHER', title: String(input.title || input.issue || '').trim().slice(0, 145), description: input.description || input.issue, imageUrl: input.imageUrl, priority: input.priority || 'MEDIUM', blocksRental: Boolean(input.blocksRental) }),
updateTicketStatus: (id, status, details={}) => request('put', `/maintenance/${id}/status`, { status, ...details })
};
}
