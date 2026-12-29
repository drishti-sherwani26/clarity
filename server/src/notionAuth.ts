
import {Client} from "@notionhq/client";
import {randomBytes,createCipheriv,createDecipheriv} from "node:crypto";
import type {Request,Response} from "express";
import mongoose from "mongoose";
import {NotionConnection,User,type Owner} from "./models";
import {origin,production} from "./config";
const {NOTION_CLIENT_ID:client_id="",NOTION_CLIENT_SECRET:client_secret="",NOTION_REDIRECT_URI:redirect_uri=""}=process.env;
const key=Buffer.from(process.env.NOTION_TOKEN_ENCRYPTION_KEY||"","base64");
const validRedirect=URL.canParse(redirect_uri)&&new URL(redirect_uri).pathname==="/notion/callback"&&(redirect_uri.startsWith("https://")||(!production&&/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(redirect_uri)));
export const enabled=!!(client_id&&client_secret&&validRedirect&&key.length===32);
const credentials={client_id,client_secret};
export function sdk(auth?:string){return new Client({auth,retry:false,logger:()=>{},timeoutMs:25000})}
type Credentials={access_token:string;refresh_token?:string|null};
function encrypt(user:string,t:Credentials){
 const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key,iv);
 cipher.setAAD(Buffer.from(user));
 const bytes=Buffer.concat([cipher.update(JSON.stringify({access_token:t.access_token,refresh_token:t.refresh_token})),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString("base64")
}
function decrypt(user:string,encoded:string):Credentials{
 const bytes=Buffer.from(encoded,"base64"),cipher=createDecipheriv("aes-256-gcm",key,bytes.subarray(0,12));
 cipher.setAAD(Buffer.from(user));cipher.setAuthTag(bytes.subarray(12,28));
 return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString("utf8"))
}
declare module "express-session"{interface SessionData{notion?:{state:string;until:number;back:string}}}
export function authorize(req:Request,back:string){
 const state=randomBytes(32).toString("base64url");
 req.session.notion={state,until:Date.now()+600000,back};
 return "https://api.notion.com/v1/oauth/authorize?"+new URLSearchParams({client_id,redirect_uri,response_type:"code",owner:"user",state})
}
export async function callback(req:Request,res:Response){
 const pending=req.session.notion,user=req.session.userId;
 const finish=(result:string,path="/settings")=>res.redirect(303,origin+path+"?notion="+result);
 if(!enabled||!user||!pending||pending.until<Date.now()||req.query.state!==pending.state)return finish("invalid");
 const consumed=await mongoose.connection.db!.collection<{_id:string;session:{userId:string;notion?:{state:string}}}>("sessions").updateOne({_id:req.sessionID,"session.userId":user,"session.notion.state":pending.state},{$unset:{"session.notion":""}});
 if(!consumed.modifiedCount)return finish("invalid");
 // Do not modify the session copy: the atomic database update consumed this state.
 if(typeof req.query.code!=="string"||!req.query.code||req.query.error)return finish("cancelled",pending.back);
 try{
 const grant=await sdk().oauth.token({...credentials,grant_type:"authorization_code",code:req.query.code,redirect_uri});
 if(!grant.access_token||!grant.workspace_id||!await User.exists({_id:user,deleting:{$ne:true}}))return finish("invalid");
 const previous=await NotionConnection.findOneAndUpdate({userId:user},{$set:{workspace:grant.workspace_id,label:grant.workspace_name||"Notion workspace",cipher:encrypt(user,grant),bot:grant.bot_id,invalid:false}},{upsert:true,returnDocument:"before"}).select("+cipher");
 if(previous&&previous.bot!==grant.bot_id)await revoke(user,previous.cipher);
 return finish("connected",pending.back);
 }catch{return finish("failed",pending.back)}
}
async function revoke(user:string,cipher:string){
 try{await sdk().oauth.revoke({...credentials,token:decrypt(user,cipher).access_token});return true}catch{return false}
}
export async function disconnect(userId:Owner){
 const old=await NotionConnection.findOneAndDelete({userId}).select("+cipher");
 return !old||await revoke(String(userId),old.cipher);
}
export class NotionProblem extends Error{}
export const statusCode=(e:unknown)=>Number((e as {status?:number})?.status)||0;
const refreshing=new Map<string,Promise<string>>();
export async function access(userId:Owner){
 if(!enabled)throw new NotionProblem("Notion is not configured on the server.");
 const account=await NotionConnection.findOne({userId}).select("+cipher");
 if(!account||account.invalid)throw new NotionProblem("Reconnect Notion in Settings.");
 const uid=String(userId);
 let tokens=decrypt(uid,account.cipher),api=sdk(tokens.access_token);
 const filter={userId,cipher:account.cipher};
 async function refresh(){
 const current=await NotionConnection.findOne({userId,workspace:account!.workspace}).select("+cipher");
 if(!current)throw new NotionProblem("Reconnect Notion in Settings.");
 if(current.cipher!==filter.cipher)return current.cipher;
 if(tokens.refresh_token){
 try{
 const next=await sdk().oauth.token({...credentials,grant_type:"refresh_token",refresh_token:tokens.refresh_token});
 if(next.workspace_id!==current.workspace||!next.access_token)throw new NotionProblem("Reconnect Notion.");
 const cipher=encrypt(uid,next);
 if((await NotionConnection.updateOne(filter,{$set:{cipher}})).matchedCount)return cipher;
 }catch(e){if(![400,401].includes(statusCode(e)))throw e}
 }
 await NotionConnection.updateOne(filter,{$set:{invalid:true}});
 throw new NotionProblem("Notion authorization expired. Reconnect in Settings.");
 }
 async function call<T>(operation:(client:Client)=>Promise<T>){
 try{return await operation(api)}catch(e){
 if(statusCode(e)!==401)throw e;
 const id=uid+":"+account!.workspace;
 if(!refreshing.has(id))refreshing.set(id,refresh().finally(()=>refreshing.delete(id)));
 filter.cipher=await refreshing.get(id)!;
 tokens=decrypt(uid,filter.cipher);api=sdk(tokens.access_token);
 try{return await operation(api)}catch(second){
 if(statusCode(second)===401){await NotionConnection.updateOne(filter,{$set:{invalid:true}});throw new NotionProblem("Reconnect Notion in Settings.")}
 throw second;
 }
 }}
 return {workspace:account.workspace,call}
}
