import type { LucideIcon } from "lucide-react";
import { Sparkline } from "./Sparkline.tsx";

interface Props {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  accent: string;
  series?: number[];
}

export function StatCard({ label, value, hint, icon: Icon, accent, series }: Props) {
  return (
    <div className="stat-card">
      <div className="stat-card-head">
        <span className="stat-icon" style={{ background: `${accent}1f`, color: accent }}>
          <Icon size={18} strokeWidth={2.2} />
        </span>
        {series && series.length > 1 && <Sparkline data={series} color={accent} />}
      </div>
      <div className="stat-value">{value}</div>
      <div className="stat-label">
        {label}
        {hint && <span className="stat-hint">{hint}</span>}
      </div>
    </div>
  );
}
