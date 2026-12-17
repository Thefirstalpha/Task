import type { WorkspaceInput, WorkspaceMethod, WorkspaceOutput } from '@shared/workspace/api'
import type { WorkspaceResult } from '@shared/workspace/model'
import type { Db } from '../db/connection'
import { deleteSourceAnalysis, getSourceAnalysis, saveSourceAnalysis } from './analysis'
import {
  applyAiChatOperations,
  getDailyBriefing,
  listDailyBriefings,
  saveDailyBriefing,
} from './assistant'
import { purgeAiUsage, recordAiUsage, summarizeAiUsage } from './ai-usage'
import { listTaskReminderStates, recordTaskReminders } from './reminders'
import {
  applyProjectDocProposal,
  createProjectDoc,
  deleteProjectDoc,
  deleteProjectDocProposal,
  getProjectDoc,
  getProjectDocProposal,
  listProjectDocRevisions,
  listProjectDocs,
  saveProjectDocProposal,
  updateProjectDoc,
} from './docs'
import {
  deleteAiConversation,
  getAiConversation,
  listAiConversations,
  saveAiConversation,
} from './conversations'
import { getSourceExtract, saveSourceExtract } from './extract'
import {
  deleteEntityProperty,
  listEntityProperties,
  listPropertyKeys,
  setEntityProperty,
} from './properties'
import { deleteSourceImpact, getSourceImpact, saveSourceImpact } from './impact'
import { getWorkContext, saveWorkContext } from './work-context'
import {
  createScheduledReminder,
  deleteScheduledReminder,
  fireScheduledReminders,
  listScheduledReminders,
  updateScheduledReminder,
} from './scheduled-reminders'
import { searchWorkspace } from './search'
import {
  createProjectEvent,
  deleteProjectEvent,
  getProjectEvent,
  getProjectTimeline,
  listProjectEvents,
  listSourceEvents,
  updateProjectEvent,
} from './events'
import { createNote, deleteNote, getNote, listNotes, updateNote } from './notes'
import { getWorkspaceOverview } from './overview'
import { createProject, deleteProject, getProject, listProjects, updateProject } from './projects'
import {
  commitSourceManual,
  deleteSource,
  getSource,
  listSources,
  updateSourceStatus,
} from './sources'
import {
  addChecklistItem,
  createTask,
  deleteChecklistItem,
  deleteTask,
  listTasks,
  toggleChecklistItem,
  updateTask,
} from './tasks'
import { addTaskComment, deleteTaskComment, listTaskComments } from './task-comments'
import { createTopic, deleteTopic, getTopicCrossView, listTopics, updateTopic } from './topics'

type HandlerMap = {
  [M in WorkspaceMethod]: (db: Db, input: WorkspaceInput<M>) => WorkspaceResult<WorkspaceOutput<M>>
}

const HANDLERS: HandlerMap = {
  workspaceOverview: (db) => getWorkspaceOverview(db),
  projectsList: (db, input) => listProjects(db, input),
  projectGet: (db, input) => getProject(db, input),
  projectCreate: (db, input) => createProject(db, input),
  projectUpdate: (db, input) => updateProject(db, input),
  projectDelete: (db, input) => deleteProject(db, input),
  topicsList: (db, input) => listTopics(db, input),
  topicCreate: (db, input) => createTopic(db, input),
  topicUpdate: (db, input) => updateTopic(db, input),
  topicDelete: (db, input) => deleteTopic(db, input),
  topicCrossView: (db, input) => getTopicCrossView(db, input),
  tasksList: (db, input) => listTasks(db, input),
  taskCreate: (db, input) => createTask(db, input),
  taskUpdate: (db, input) => updateTask(db, input),
  taskDelete: (db, input) => deleteTask(db, input),
  taskChecklistAdd: (db, input) => addChecklistItem(db, input),
  taskChecklistToggle: (db, input) => toggleChecklistItem(db, input),
  taskChecklistDelete: (db, input) => deleteChecklistItem(db, input),
  taskCommentsList: (db, input) => listTaskComments(db, input),
  taskCommentAdd: (db, input) => addTaskComment(db, input),
  taskCommentDelete: (db, input) => deleteTaskComment(db, input),
  notesList: (db, input) => listNotes(db, input),
  noteGet: (db, input) => getNote(db, input),
  noteCreate: (db, input) => createNote(db, input),
  noteUpdate: (db, input) => updateNote(db, input),
  noteDelete: (db, input) => deleteNote(db, input),
  projectEventsList: (db, input) => listProjectEvents(db, input),
  projectEventGet: (db, input) => getProjectEvent(db, input),
  sourceEventsList: (db, input) => listSourceEvents(db, input),
  projectEventCreate: (db, input) => createProjectEvent(db, input),
  projectEventUpdate: (db, input) => updateProjectEvent(db, input),
  projectEventDelete: (db, input) => deleteProjectEvent(db, input),
  projectTimeline: (db, input) => getProjectTimeline(db, input),
  sourcesList: (db, input) => listSources(db, input),
  sourceGet: (db, input) => getSource(db, input),
  sourceUpdateStatus: (db, input) => updateSourceStatus(db, input),
  sourceDelete: (db, input) => deleteSource(db, input),
  sourceCommitManual: (db, input) => commitSourceManual(db, input),
  sourceAnalysisGet: (db, input) => getSourceAnalysis(db, input),
  sourceAnalysisSave: (db, input) => saveSourceAnalysis(db, input),
  sourceAnalysisDelete: (db, input) => deleteSourceAnalysis(db, input),
  sourceExtractGet: (db, input) => getSourceExtract(db, input),
  sourceExtractSave: (db, input) => saveSourceExtract(db, input),
  workspaceSearch: (db, input) => searchWorkspace(db, input),
  briefingGet: (db, input) => getDailyBriefing(db, input),
  briefingSave: (db, input) => saveDailyBriefing(db, input),
  briefingsList: (db, input) => listDailyBriefings(db, input),
  aiUsageRecord: (db, input) => recordAiUsage(db, input),
  taskRemindersList: (db) => listTaskReminderStates(db),
  taskRemindersRecord: (db, input) => recordTaskReminders(db, input),
  aiUsageSummary: (db) => summarizeAiUsage(db),
  aiUsagePurge: (db, input) => purgeAiUsage(db, input),
  aiChatApply: (db, input) => applyAiChatOperations(db, input),
  sourceImpactGet: (db, input) => getSourceImpact(db, input),
  entityPropertiesList: (db, input) => listEntityProperties(db, input),
  entityPropertySet: (db, input) => setEntityProperty(db, input),
  entityPropertyDelete: (db, input) => deleteEntityProperty(db, input),
  entityPropertyKeys: (db, input) => listPropertyKeys(db, input),
  aiConversationsList: (db, input) => listAiConversations(db, input),
  aiConversationGet: (db, input) => getAiConversation(db, input),
  aiConversationSave: (db, input) => saveAiConversation(db, input),
  aiConversationDelete: (db, input) => deleteAiConversation(db, input),
  scheduledRemindersList: (db, input) => listScheduledReminders(db, input),
  scheduledReminderCreate: (db, input) => createScheduledReminder(db, input),
  scheduledReminderUpdate: (db, input) => updateScheduledReminder(db, input),
  scheduledReminderDelete: (db, input) => deleteScheduledReminder(db, input),
  scheduledRemindersFire: (db, input) => fireScheduledReminders(db, input),
  sourceImpactSave: (db, input) => saveSourceImpact(db, input),
  sourceImpactDelete: (db, input) => deleteSourceImpact(db, input),
  projectDocsList: (db, input) => listProjectDocs(db, input),
  projectDocGet: (db, input) => getProjectDoc(db, input),
  projectDocRevisionsList: (db, input) => listProjectDocRevisions(db, input),
  projectDocCreate: (db, input) => createProjectDoc(db, input),
  projectDocUpdate: (db, input) => updateProjectDoc(db, input),
  projectDocDelete: (db, input) => deleteProjectDoc(db, input),
  projectDocProposalGet: (db, input) => getProjectDocProposal(db, input),
  projectDocProposalSave: (db, input) => saveProjectDocProposal(db, input),
  projectDocProposalDelete: (db, input) => deleteProjectDocProposal(db, input),
  projectDocProposalApply: (db, input) => applyProjectDocProposal(db, input),
  workContextGet: (db) => getWorkContext(db),
  workContextSave: (db, input) => saveWorkContext(db, input),
}

export function dispatchWorkspace<M extends WorkspaceMethod>(
  db: Db,
  method: M,
  input: WorkspaceInput<M>,
): WorkspaceResult<WorkspaceOutput<M>> {
  return HANDLERS[method](db, input)
}
