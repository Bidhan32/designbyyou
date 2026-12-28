import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { unclaimedDesign } from "../../guestTrial";

export default function GuestDesignReturn({ busy = false }) {
  const navigate = useNavigate();
  // Keep just the ID in the form. Don't parse a large project on every keystroke.
  const [id] = useState(() => unclaimedDesign()?.id);
  const [expired, setExpired] = useState(false);
  if (!id) return null;
  if (expired) return <p role="status">This guest design is no longer available in this tab.</p>;
  return <button type="button" className="auth-link min-h-11" disabled={busy}
    onClick={() => {
      if (unclaimedDesign()?.id !== id) return setExpired(true);
      navigate("/try/fashion-editor?trial=" + id, { replace: true });
    }}>Return to my guest design</button>;
}
