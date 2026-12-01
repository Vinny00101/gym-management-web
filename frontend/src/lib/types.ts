// Contratos da API (backend/src/modules/**).
export type Role = 'admin' | 'trainer' | 'member'
export type UserStatus = 'active' | 'inactive' | 'suspended'
export type DivisionType = 'day' | 'muscleGroup'
export type PlanAction = 'created' | 'updated' | 'divisionAdded' | 'exerciseAdded' | 'assigned'

export interface SessionUser { id: number; name: string; role: Role }
export interface LoginResult { accessToken: string; user: SessionUser }

export interface Person { id: number; name: string; email: string }
export interface Member extends Person {
  role: Role
  status: UserStatus
  instructor?: Person | null
}
export interface Staff extends Person { role: Role; status: UserStatus }
export interface MemberList { data: Member[]; total: number; page: number; limit: number; totalPages: number }

export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }
export interface CheckIn { id: number; memberId: number; checkedInAt: string; localDate: string }
export interface InactiveMember extends Person { lastCheckIn: string | null }

export interface PeriodTotal { period: string; total: number }
export interface Frequency { daily: PeriodTotal[]; monthly: PeriodTotal[] }
export interface PeakHours { date: string; hours: { hour: number; total: number }[] }

export interface Exercise { id: number; name: string; sets: number; repetitions: number }
export interface CurrentPlan {
  id: number
  name: string
  objective: string
  assignedAt: string | null
  divisions: { id: number; name: string; type: DivisionType; exercises: Exercise[] }[]
}
export interface PlanSummary {
  id: number
  name: string
  objective: string
  trainer: { id: number; name: string }
  members: { id: number; name: string; assignedAt: string | null }[]
  divisionCount: number
  createdAt: string
  updatedAt: string
}
export interface FullPlan extends PlanSummary {
  divisions: {
    id: number
    name: string
    type: DivisionType
    order: number
    exercises: (Exercise & { notes: string | null; order: number })[]
  }[]
}
export interface PlanEvent { id: number; planId: number; actorId: number; action: PlanAction; memberId: number | null; createdAt: string }

export interface ExerciseInput { id?: number; name: string; sets: number; repetitions: number; notes?: string; order: number }
export interface DivisionInput { id?: number; name: string; type: DivisionType; order: number; exercises: ExerciseInput[] }
