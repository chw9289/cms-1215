import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

export interface AppUserLookup {
  pkid: number;
  userId: string;
  userName: string;
}

export interface AppRoleLookup {
  pkid: number;
  roleId: string;
  roleName: string;
}

export interface PublishStatusLookup {
  pkid: number;
  description: string;
}

export interface PartnerLookup {
  pkid: number;
  name: string;
}

export interface CourseGroupLookup {
  pkid: number;
  description: string;
}

export interface CourseLookup {
  pkid: number;
  courseId: string;
  title: string;
}

export interface CertificationLookup {
  pkid: number;
  title: string;
  partnerName: string;
}

export interface JobCategoryLookup {
  pkid: number;
  description: string;
}

export interface TrainingCenterLookup {
  pkid: number;
  name: string;
}

/** Promotion2 item for the PromoCode autocomplete; topic / description can prefill a featured item. */
export interface PromotionLookup {
  pkid: number;
  promoCode: string;
  topic: string;
  description: string;
}

/** A model with a ModelPrice row (Token 使用量 filter). */
export interface ModelLookup {
  model: string;
}

/** An agent type found in the caller's token usage (Token 使用量 filter): 'main' or a subagent's type. */
export interface AgentTypeLookup {
  agentType: string;
}

/** Slim lists for dropdowns: GET /api/lookups/{plural}. */
@Injectable({ providedIn: 'root' })
export class LookupService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/lookups`;

  /** Models with a price, by name. */
  models(): Observable<ModelLookup[]> {
    return this.http.get<ModelLookup[]>(`${this.baseUrl}/models`);
  }

  /** Agent types in token usage the caller can see (an Admin: everyone's), 'main' first. */
  agentTypes(): Observable<AgentTypeLookup[]> {
    return this.http.get<AgentTypeLookup[]>(`${this.baseUrl}/agent-types`);
  }

  appUsers(): Observable<AppUserLookup[]> {
    return this.http.get<AppUserLookup[]>(`${this.baseUrl}/app-users`);
  }

  /** Ordered by RoleId. */
  appRoles(): Observable<AppRoleLookup[]> {
    return this.http.get<AppRoleLookup[]>(`${this.baseUrl}/app-roles`);
  }

  /** Ordered by pkid. */
  publishStatuses(): Observable<PublishStatusLookup[]> {
    return this.http.get<PublishStatusLookup[]>(`${this.baseUrl}/publish-statuses`);
  }

  /** Ordered by DisplayOrder, then pkid. */
  partners(): Observable<PartnerLookup[]> {
    return this.http.get<PartnerLookup[]>(`${this.baseUrl}/partners`);
  }

  /** Ordered by Description, then pkid. */
  courseGroups(): Observable<CourseGroupLookup[]> {
    return this.http.get<CourseGroupLookup[]>(`${this.baseUrl}/course-groups`);
  }

  /** Ordered by CourseId, then pkid. */
  courses(): Observable<CourseLookup[]> {
    return this.http.get<CourseLookup[]>(`${this.baseUrl}/courses`);
  }

  /** Ordered by partner DisplayOrder, then Title. */
  certifications(): Observable<CertificationLookup[]> {
    return this.http.get<CertificationLookup[]>(`${this.baseUrl}/certifications`);
  }

  /** Ordered by Description, then pkid. */
  jobCategories(): Observable<JobCategoryLookup[]> {
    return this.http.get<JobCategoryLookup[]>(`${this.baseUrl}/job-categories`);
  }

  /** Ordered by DisplayOrder, then pkid. */
  trainingCenters(): Observable<TrainingCenterLookup[]> {
    return this.http.get<TrainingCenterLookup[]>(`${this.baseUrl}/training-centers`);
  }

  /** PromoCodes containing `keyword` (all when blank), newest code first, at most `take` (server caps at 100). */
  promotions(keyword: string, take = 20): Observable<PromotionLookup[]> {
    return this.http.get<PromotionLookup[]>(`${this.baseUrl}/promotions`, {
      params: { keyword: keyword.trim(), take },
    });
  }
}

/** Display label for a user option: `UserName (UserId)`. */
export function appUserLabel(u: AppUserLookup): string {
  return u.userName === u.userId ? u.userId : `${u.userName} (${u.userId})`;
}

/** Display label for a role option: `RoleName (RoleId)`. */
export function appRoleLabel(r: AppRoleLookup): string {
  return r.roleName === r.roleId ? r.roleId : `${r.roleName} (${r.roleId})`;
}

/** Display label for a course option: `CourseId Title`. */
export function courseLabel(c: CourseLookup): string {
  return `${c.courseId} ${c.title}`;
}

/** Display label for a certification option: `Title（PartnerName）`. */
export function certificationLabel(c: CertificationLookup): string {
  return c.partnerName ? `${c.title}（${c.partnerName}）` : c.title;
}
