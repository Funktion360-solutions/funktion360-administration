export type RepositoryRow = {
 name:string; repositoryId:number|null; visibility:string; defaultBranch:string|null; defaultHead:string|null; archived:boolean;
 branches:{name:string;head:string;protected:boolean}[];
 commits:{sha:string;committedAt:string}[];
 pulls:{number:number;head:string;state:string;draft:boolean;updatedAt:string}[];
 runs:{id:number;workflowId:number;head:string;status:string;conclusion:string|null;event:string;updatedAt:string}[];
 coverage:{branches:string;commits:string;pulls:string;runs:string};
 ci:{state:string;observedWorkflows:number;requiredChecksVerified:boolean;releaseVerified:boolean};
};
export type RepositoryView = {state:"fresh"|"denied"|"unavailable"|"disabled";reason:string|null;repositories:RepositoryRow[];observedAt:string|null;cache:"none"|"hit"|"miss"};
export function createProviderReadService(config:{installationId:number;allowedRepositories:readonly string[];authorize:(context:unknown,options:{signal:AbortSignal})=>Promise<unknown>;checkSource:(options:{installationId:number;repositories:string[];signal:AbortSignal})=>Promise<boolean>;readProvider:(names:string[],options:{signal:AbortSignal})=>Promise<unknown>;clock?:()=>number;ttlMs?:number;maxEntries?:number;checkTimeoutMs?:number;readTimeoutMs?:number}):{read(context:unknown):Promise<RepositoryView>;invalidate():void};
