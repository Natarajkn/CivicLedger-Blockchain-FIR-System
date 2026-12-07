export default function StatCard({ label, value, meta, icon, accent = "blue" }) {
  return (
    <div className="stat-card">
      <div className="stat-card-top">
        {icon && <span className={`stat-icon stat-icon-${accent}`}>{icon}</span>}
        <div className="stat-label">{label}</div>
      </div>
      <div className="stat-value">{value}</div>
      {meta && <div className="stat-meta">{meta}</div>}
    </div>
  );
}
