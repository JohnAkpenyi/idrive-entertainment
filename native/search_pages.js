// Inserted into the pinned daemon by tools/native_package.py. Only the
// daemon handles continuation tokens. A client can ask for the next batch
// of its current search or feed, never supply a token or destination.
function searchPage(root){
    // The unit runs this daemon on system Node 8. Node 22 is for thumbnails.
    const continued=root.continuationContents||{};
    const sections=(root.contents&&root.contents.sectionListRenderer)||continued.sectionListContinuation;
    const shelves=sections&&Array.isArray(sections.contents)?sections.contents:[];
    const shelf=shelves.find(s=>s&&s.shelfRenderer&&s.shelfRenderer.content&&s.shelfRenderer.content.horizontalListRenderer);
    const row=shelf?shelf.shelfRenderer.content.horizontalListRenderer:continued.horizontalListContinuation;
    function next(list){
        if(!list)return '';
        const first=list.continuations&&list.continuations[0];
        if(first&&first.nextContinuationData&&first.nextContinuationData.continuation)
            return first.nextContinuationData.continuation;
        const item=Array.isArray(list.items)&&list.items.find(x=>x&&x.continuationItemRenderer);
        const endpoint=item&&item.continuationItemRenderer.continuationEndpoint;
        return endpoint&&endpoint.continuationCommand&&endpoint.continuationCommand.token;
    }
    const token=next(row)||next(sections);
    // The other shelves in TV search can contain unrelated suggestions.
    const items=feedItems(row||root).slice(0,FEED_MAX);
    return {items,token:typeof token==='string'?token:''};
}
Daemon.prototype.search = async function (q,request,more) {
    q=typeof q==='string'?q.trim().slice(0,160):'';
    if(!q)return this.emit({ev:'error',msg:'empty search'});
    const client=this.client,gen=this.account.gen;
    const session=more?this.searchSession:(this.searchSession={q,request,gen,token:'',busy:false});
    if(!session||session.busy||session.q!==q||session.request!==request||gen!==session.gen||more&&!session.token)return;
    session.busy=true;
    const active=()=>this.client===client&&this.searchSession===session&&gen===this.account.gen;
    const body={context:{client:tvClient(this.hl,this.gl)}};
    if(more)body.continuation=session.token;else body.query=q;
    const ask=tok=>this.account.json('POST',YT+'/youtubei/v1/search',body,tok?{Authorization:'Bearer '+tok}:null);
    const reply={ev:'results',q,request,append:more};
    try{
        const tok=await this.account.token(false).catch(()=>null);
        if(!active())return;
        let r=await ask(tok);
        if(r.status===401&&tok&&active())r=await ask(null);
        if(!active())return;
        if(r.status!==200||!r.j)throw Error('search unavailable');
        const page=searchPage(r.j);
        session.token=page.token===session.token?'':page.token;
        reply.items=page.items;reply.more=!!session.token;
    }catch(e){reply.error='search unavailable'}
    finally{session.busy=false}
    if(active())this.emit(reply);
};

// TV browse responses may continue the whole feed or individual shelves.
// Prefer the next group of shelves. Never follow links attached to a video.
function feedContinuations(root){
    const main=[],rows=[];
    function walk(node,shelf){
        if(!node||typeof node!=='object'||node.tileRenderer||node.lockupViewModel)return;
        const out=shelf?rows:main;
        if(Array.isArray(node.continuations)){
            node.continuations.forEach(c=>{
                const next=c&&c.nextContinuationData;
                if(next)out.push(next.continuation)
            })
        }
        const item=node.continuationItemRenderer,endpoint=item&&item.continuationEndpoint;
        if(endpoint&&endpoint.continuationCommand)out.push(endpoint.continuationCommand.token);
        Object.keys(node).forEach(k=>{
            if(k==='continuations'||k==='continuationItemRenderer'||k==='trackingParams')return;
            walk(node[k],shelf||k==='horizontalListRenderer'||k==='horizontalListContinuation')
        })
    }
    ['contents','continuationContents','onResponseReceivedActions','onResponseReceivedEndpoints']
        .forEach(k=>walk(root[k],false));
    return main.concat(rows).filter(t=>typeof t==='string'&&t.length&&t.length<=16384);
}
Daemon.prototype.feedPage = async function(which,request,more){
    if(which!=='home'&&which!=='subs')return this.emit({ev:'feed',which,request,error:'unknown feed'});
    const client=this.client,gen=this.account.gen;
    const session=more?this.searchSession:(this.searchSession={
        which,request,gen,busy:false,tokens:[],seen:new Set(),pending:[]
    });
    if(!session||session.busy||session.which!==which||session.request!==request||gen!==session.gen)return;
    const active=()=>this.client===client&&this.searchSession===session&&gen===this.account.gen;
    const reply={ev:'feed',which,request,append:more};
    session.busy=true;
    try{
        if(!more||(!session.pending.length&&session.tokens.length)){
            const token=session.tokens[0];
            const ask=auth=>token?this.account.json('POST',YT+'/youtubei/v1/browse',
                {context:{client:this.account.client()},continuation:token},{Authorization:'Bearer '+auth}):
                this.account.browse(FEEDS[which],auth);
            let auth=await this.account.token(false);
            if(!active())return;
            let r=await ask(auth);
            if(r.status===401&&active()){
                auth=await this.account.token(true);
                if(!active())return;
                r=await ask(auth)
            }
            if(!active())return;
            if(r.status!==200||!r.j)throw Error('feed unavailable');
            const next=feedContinuations(r.j);
            session.pending=feedItems(r.j);
            if(token)session.tokens.shift();
            next.forEach(t=>{
                if(session.tokens.length>=32||session.seen.has(t))return;
                session.tokens.push(t);session.seen.add(t);
                if(session.seen.size>128)session.seen.delete(session.seen.values().next().value)
            })
        }
        // Drain large initial responses locally before another network request.
        reply.items=session.pending.splice(0,40);
        reply.more=!!(session.pending.length||session.tokens.length)
    }catch(e){reply.error='feed unavailable'}
    finally{session.busy=false}
    if(active())this.emit(reply);
};
