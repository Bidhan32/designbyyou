import { useConfirmation } from "../../components/ConfirmationProvider";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import API from "../../api/axios";
import {useAuth} from "../../context/AuthContext.helpers";

export default function DeleteProjectButton({ item, upload = false, preview, onDeleted }) {
  const confirmAction = useConfirmation();
  const {user}=useAuth();
  const [busy, setBusy] = useState(false);

  async function remove() {
    const effect = upload ? "This also removes it from Showcase." : "Any published Showcase copy stays available.";
    await confirmAction({title:"Delete this design?", detail:item.title, image:preview, label:"Delete design", description:effect}, async () => {
      setBusy(true);

      try {
        const path = upload ? "/creators/studio/assets/" : "/creators/editor-projects/";
        await API.delete(path + encodeURIComponent(item.id), { params: upload ? {} : { version: item.version } });
        if(!upload){
          void import("../sketches/editor/comparisonStorage.js")
            .then(({comparisonStorage,comparisonKey})=>comparisonStorage.clear(comparisonKey(user,item.id)))
            .catch(()=>{/* Browser storage may be unavailable after deletion. */});
        }
        onDeleted(item.id);
      } catch (err) {
        throw new Error(err.response?.data?.message || "Could not delete this design. Try again.");
      } finally {
        setBusy(false);
      }
    });
  }
  return <div className="mt-3 border-t border-line pt-2">
    <button type="button" disabled={busy} onClick={remove} aria-label={"Delete " + item.title}
      className="inline-flex min-h-10 items-center gap-2 text-sm text-red-700 hover:underline dark:text-red-300">
      <Trash2 size={16} aria-hidden="true" />{busy ? "Deleting..." : "Delete"}
    </button>
  </div>;
}
