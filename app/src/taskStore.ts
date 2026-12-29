import type { SupabaseClient } from '@supabase/supabase-js'
import type { BatchStore } from './batchStore.ts'

export type Task = {workId:string,batchId:string,name:string,position:number,target:number,started:number,
  good:number,scrap:number,rework:number,workerId?:string,state:'idle'|'running'|'paused'|'finished',
  minutes:number,issue?:string}
export type TaskAction = 'begin'|'pause'|'resume'|'finish'|'good'|'scrap'|'rework'|'issue'
export type TaskStore = {
  owner:boolean
  demo:boolean
  list():Promise<{tasks:Task[],workers:string[]}>
  assign(workId:string,workerId:string):Promise<void>
  log(workId:string,action:TaskAction,quantity:number,note:string,requestId:string):Promise<void>
}

export function createTaskStore(client:SupabaseClient|null, org:string,owner:boolean,batches:BatchStore|null,
  assignments:Map<string,string>, clock=Date.now):TaskStore {
  if (client) {
    const args = {p_organization_id:org}
    return {
      owner,demo:false,
      async list() {
        const [rows,team] = await Promise.all([client.rpc('list_tasks',args).throwOnError(),
          owner ? client.rpc('list_work_team',args).throwOnError() : Promise.resolve({data:[]})])
        const tasks:Task[] = []
        for (const row of rows.data) tasks.push({workId:row.work_id,batchId:row.batch_id,position:row.position_no,
          target:row.target,started:row.started,name:row.name,workerId:row.worker_id ?? undefined,
          good:row.good,scrap:row.scrap,rework:row.rework,state:row.state,minutes:Number(row.minutes),issue:row.issue})
        return {tasks,workers:team.data.map((r:{user_id:string})=>r.user_id)}
      },
      async assign(workId,workerId) {
        await client.rpc('assign_task',{...args,p_work_id:workId,p_worker_id:workerId}).throwOnError()
      },
      async log(workId,action,quantity,note,requestId) {
        await client.rpc('log_task',{...args,p_work_id:workId,p_action:action,p_quantity:quantity,
          p_note:note.trim(),p_request_id:requestId}).throwOnError()
      },
    }
  }
  const workers = ['demo-001','demo-002']
  const task:Task = {workId:'demo-cut',batchId:'demo-batch',name:'Kesim',position:1,target:8,started:8,
    good:0,scrap:0,rework:0,workerId:workers[0],state:'idle',minutes:0}
  const keys = new Map<string,string>()
  let elapsed=0, since=0
  return {
    owner,demo:true,
    async list() {
      if (!owner) return {workers:[],tasks:[{...task,minutes:Math.floor((elapsed+(task.state==='running'?clock()-since:0))/60000)}]}
      const tasks:Task[] = []
      for (const b of (await batches!.list()).batches) for (const step of b.steps) {
        tasks.push({workId:step.id,batchId:b.id,name:step.name,position:step.position,target:step.target,
          started:step.started,good:step.good,scrap:0,rework:0,workerId:assignments.get(step.id),state:'idle',minutes:0})
      }
      return {tasks,workers}
    },
    async assign(id,worker) {
      if (!owner || !workers.includes(worker) || !(await this.list()).tasks.some(t=>t.workId===id))
        throw new Error('Atama yapılamadı.')
      assignments.set(id,worker)
    },
    async log(id,action,n,note,key) {
      if (owner || id!==task.workId) throw new Error('Görev yetkisi yok.')
      const signature = JSON.stringify([id,action,n,note])
      if (keys.has(key)) {
        if (keys.get(key)!==signature) throw new Error('İstek değişti.')
        return
      }
      const now = clock()
      const running = task.state==='running'
      if (action==='begin' && (task.state==='idle'||task.state==='finished') ||
          action==='resume' && task.state==='paused') {
        since=now
        task.state='running'
      } else if (action==='pause' && running || action==='finish' && (running || task.state==='paused')) {
        if (running) elapsed+=now-since
        task.state=action==='pause'?'paused':'finished'
      } else if (action==='issue' && note.trim()) {
        task.issue=note.trim()
      } else if (running && (action==='good'||action==='scrap'||action==='rework') &&
          Number.isSafeInteger(n) && n>0 && task.good+task.scrap+task.rework+n<=task.started) {
        task[action]+=n
      } else throw new Error('İşlem veya miktar geçersiz.')
      keys.set(key,signature)
    },
  }
}
