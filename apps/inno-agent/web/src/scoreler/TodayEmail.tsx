import {useEffect,useState} from 'react';
import {ChevronRight} from 'lucide-react';

type Message={uid:number;subject:string;from:string;unread?:boolean};
type MailPreview={configured:boolean;messages:Message[]};

export function TodayEmail({en,open}:{en:boolean;open:()=>void}){
  const [mail,setMail]=useState<MailPreview|null>(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const desktop=window.scorelerDesktop;
    if(!desktop?.mail){setFailed(true);return;}
    let active=true;
    const receive=(value:MailPreview)=>{
      if(active){setMail(value);setFailed(false);}
    };
    void desktop.mail('state').then(receive).catch(()=>{if(active)setFailed(true);});
    const unsubscribe=desktop.onMailState?.(receive);
    return()=>{active=false;unsubscribe?.();};
  },[]);
  const messages=mail?.messages?.slice(0,5)??[];
  return <section className="today-email">
    <div className="section-heading">
      <h2>{en?'Recent emails':'最近邮件'}</h2>
      <button type="button" className="text-button" onClick={open}>{en?'Open inbox':'打开收件箱'}<ChevronRight size={13}/></button>
    </div>
    {messages.length?<ul className="today-preview-list">{messages.map(message=><li key={message.uid}>
      <strong>{message.unread&&<span className="email-unread" aria-label={en?'Unread':'未读'}/>}
        {message.subject||(en?'No subject':'无主题')}</strong>
      <span>{message.from}</span>
    </li>)}</ul>:<p className="inline-empty">{failed?(en?'Email is unavailable.':'邮件暂不可用。'):
      !mail?(en?'Loading…':'正在加载…'):!mail.configured?(en?'Connect your school email to view messages.':'连接学校邮箱后即可查看邮件。'):
      (en?'No recent emails.':'暂无最近邮件。')}</p>}
  </section>;
}
