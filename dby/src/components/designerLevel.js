export function designerLevel(completed, tier) {
  if (completed !== null && completed !== undefined && completed !== "" && Number.isFinite(Number(completed)) && Number(completed) >= 0) {
    const count = Number(completed);
    return count >= 50 ? "Diamond" : count >= 35 ? "Platinum" : count >= 20 ? "Gold" : count >= 5 ? "Silver" : "Bronze";
  }
  const name = String(tier || "").toLowerCase();
  return ["bronze", "silver", "gold", "platinum", "diamond"].includes(name) ? name[0].toUpperCase() + name.slice(1) : null;
}
