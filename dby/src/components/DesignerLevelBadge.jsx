import { Award } from "lucide-react";
import { designerLevel } from "./designerLevel";

export default function DesignerLevelBadge({ completed, tier }) {
  const level = designerLevel(completed, tier);
  if (!level) return null;
  const colors = { Bronze: "#a85d30", Silver: "#6b7280", Gold: "#a67600", Platinum: "#527789", Diamond: "#7656bf" };
  return <span style={{ color: colors[level], borderColor: colors[level] }} className="inline-flex items-center gap-1 rounded-full border bg-surface px-2.5 py-1 text-xs font-semibold"><Award size={14} aria-hidden="true" />{level} designer</span>;
}
