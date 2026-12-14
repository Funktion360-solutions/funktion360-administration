// Synthetic data only. No real repository names or GitHub credentials.
const now="2026-01-01T10:00:00Z";
const a="a".repeat(40),b="b".repeat(40),c="c".repeat(40);
const repo="example/demo";
export const fixture={repo,a,b,c,now};
export function mockTransport(overrides={}){
  const calls=[];
  const data={
    repository:{item:{full_name:repo,visibility:"private",default_branch:"main",archived:false,description:"hidden description"}},
    branches:[{name:"main",commit:{sha:a},protected:true},{name:"feature/demo",commit:{sha:b},protected:false}],
    commits:[{sha:a,commit:{committer:{date:now},message:"hidden message"}},{sha:c,commit:{committer:{date:now}}}],
    pulls:[{number:7,head:{sha:b},state:"open",draft:true,updated_at:now,title:"hidden title",user:{login:"hidden user"}}],
    runs:[{id:10,workflow_id:1,head_sha:a,status:"completed",conclusion:"failure",event:"push",updated_at:now},
      {id:11,workflow_id:1,head_sha:a,status:"completed",conclusion:"success",event:"push",updated_at:"2026-01-01T10:01:00Z"},
      {id:12,workflow_id:2,head_sha:b,status:"completed",conclusion:"failure",event:"pull_request",updated_at:now}]
  };
  Object.assign(data,overrides);
  const transport=async args=>{
    calls.push(args);
    const d=data[args.kind];
    if(typeof d==="function")return d(args);
    if(args.kind==="repository")return {status:200,...d};
    const offset=(args.page-1)*args.perPage;
    return {status:200,items:d.slice(offset,offset+args.perPage),hasNext:offset+args.perPage<d.length};
  };
  return {transport,calls};
}
