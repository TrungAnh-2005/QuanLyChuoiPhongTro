const toneClasses = {
  purple: 'bg-purple-600 text-white',
  amber: 'bg-amber-500 text-white',
  rose: 'bg-rose-600 text-white',
};

export default function NavCountBadge({ count, tone = 'purple' }) {
  const value = Number(count) || 0;
  if (value <= 0) return null;

  return (
    <span
      aria-label={`${value} mục đang chờ`}
      className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black shadow-xs animate-pulse ${toneClasses[tone] || toneClasses.purple}`}
    >
      {value > 99 ? '99+' : value}
    </span>
  );
}
