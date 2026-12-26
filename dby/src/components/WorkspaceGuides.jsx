import {useNavigate} from "react-router-dom";
import Walkthrough from "./Walkthrough";
import {workspaceTopics} from "./workspaceTopics";

export default function WorkspaceGuides({role,pathname,onClose,prefs,initialGuide}){
  const navigate=useNavigate();
  return <Walkthrough role={role} scope="workspace" title="Workspace guides" topics={workspaceTopics(role,pathname)}
    prefs={prefs} initialGuide={initialGuide}
    pathname={pathname} onVisit={navigate} onClose={onClose}/>;
}
