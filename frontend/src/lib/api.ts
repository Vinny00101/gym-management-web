import { http, statusOf } from './http'
import type {
  CheckIn, CurrentPlan, DivisionInput, DivisionType, Frequency, FullPlan, InactiveMember,
  LoginResult, Member, MemberList, Paged, PeakHours, PlanEvent, PlanSummary, Role, Staff, UserStatus,
} from './types'

type Period = { from?: string; to?: string }

/** Remove filtros vazios: a API rejeita string vazia em datas e enums. */
function clean(params: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== null))
}

async function get<T>(url: string, params: Record<string, unknown> = {}): Promise<T> {
  return (await http.get<T>(url, { params: clean(params) })).data
}

export const api = {
  login: async (email: string, password: string) =>
    (await http.post<LoginResult>('/auth/login', { email, password })).data,
  logout: () => http.post('/auth/logout'),

  me: () => get<Member>('/me'),
  members: (q: { status?: UserStatus | ''; page?: number; limit?: number } = {}) => get<MemberList>('/members', q),
  member: (id: number) => get<Member>(`/members/${id}`),
  createMember: async (body: { name: string; email: string; password: string }) =>
    (await http.post<Member>('/members', body)).data,
  updateMember: async (id: number, body: { name?: string; email?: string }) =>
    (await http.patch<Member>(`/members/${id}`, body)).data,
  setStatus: async (id: number, status: UserStatus) =>
    (await http.patch<Member>(`/members/${id}/status`, { status })).data,
  assignTrainer: async (id: number, trainerId: number) =>
    (await http.put<Member>(`/members/${id}/trainer`, { trainerId })).data,

  staff: () => get<Staff[]>('/staff'),
  createStaff: async (body: { name: string; email: string; password: string; role: Role }) =>
    (await http.post<Staff>('/staff', body)).data,

  checkIns: (q: Period & { memberId?: number; page?: number; pageSize?: number } = {}) =>
    get<Paged<CheckIn>>('/check-ins', q),
  checkIn: async (memberId?: number) =>
    (await http.post<CheckIn>('/check-ins', memberId ? { memberId } : {})).data,

  frequency: (q: Period = {}) => get<Frequency>('/reports/frequency', q),
  peakHours: (date?: string) => get<PeakHours>('/reports/peak-hours', { date }),
  inactiveMembers: (q: { page?: number; pageSize?: number } = {}) =>
    get<Paged<InactiveMember>>('/reports/inactive-members', q),

  /** Treino ativo, ou `null` quando o membro ainda não tem um. */
  async currentPlan(memberId: number): Promise<CurrentPlan | null> {
    try {
      return await get<CurrentPlan>(`/members/${memberId}/workout-plan`)
    } catch (error) {
      if (statusOf(error) === 404) return null
      throw error
    }
  },
  /** Trainer: os planos que criou. Admin: todos. */
  plans: (q: { search?: string; page?: number; pageSize?: number } = {}) => get<Paged<PlanSummary>>('/workout-plans', q),
  plan: (id: number) => get<FullPlan>(`/workout-plans/${id}`),
  createPlan: async (body: {
    name: string
    objective: string
    divisions: { name: string; type: DivisionType; order: number }[]
  }) => (await http.post<{ id: number; divisions: { id: number; order: number }[] }>('/workout-plans', body)).data,
  updatePlan: (id: number, body: { name: string; objective: string; divisions: DivisionInput[] }) =>
    http.patch(`/workout-plans/${id}`, body),
  assignPlan: (id: number, memberId: number) => http.post(`/workout-plans/${id}/assign`, { memberId }),
  planEvents: (id: number) => get<{ items: PlanEvent[]; total: number }>(`/workout-plans/${id}/events`),
}
