/**
 * 아리랑 에이전트 도구 = 규칙 기반 함수 (CLAUDE.md 2장 "AI는 해석, 코드는 실행")
 *
 * 조회·제안 (시트 안 바꿈): getDuties, findMember, listCandidates, assignDuty, createNotifications,
 *                           assignmentNotifications, requestApplications
 * 실행 (시트 바꿈, 사용자 확인 후에만): executeAction, sendNotifications — LLM 도구 목록에 넣지 않는다
 *
 * 시트 이름("찬양" 등)으로 분기하지 않는다. 스냅샷의 boards / room 구분과 신청 탭 유무로 동작한다.
 */
export { getDuties, countAssignments, roleLabel, dutyLabel, findBoard, type Duty } from "./duties";
export { findMember, type FindMemberResult } from "./members";
export { listCandidates, candidateCard, type Candidate, type CandidateInput, type CandidatesResult } from "./candidates";
export { assignDuty, canAssign, type AssignInput } from "./assign";
export {
  createNotifications,
  assignmentNotifications,
  requestApplications,
  type NotificationRequest,
} from "./notifications";
export { executeAction, sendNotifications } from "./execute";
export { searchDocs, type SearchDocsResult } from "./docs";
