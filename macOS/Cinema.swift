import Cocoa
import WebKit

// A bounded, in-memory response cache. Its keys never contain API credentials.
final class ResponseCache {
    private final class Entry {
        let data:Data
        let until:TimeInterval
        init(_ data:Data,_ seconds:TimeInterval){self.data=data;until=ProcessInfo.processInfo.systemUptime+seconds}
    }
    private let values=NSCache<NSString,Entry>()
    init(){values.totalCostLimit=4*1024*1024;values.countLimit=48}
    func lookup(_ key:String)->Object?{
        guard let entry=values.object(forKey:key as NSString),entry.until>ProcessInfo.processInfo.systemUptime else{return nil}
        return (try? JSONSerialization.jsonObject(with:entry.data)) as? Object
    }
    func store(_ key:String,_ data:Data,_ seconds:TimeInterval){
        if seconds>0 && data.count<=512*1024 {values.setObject(Entry(data,seconds),forKey:key as NSString,cost:data.count)}
    }
    func reset(){values.removeAllObjects()}
}

final class Cinema {
    private let cache=ResponseCache()
    private var searchTask:URLSessionDataTask?
    func cancelDownloads(){tasks.forEach{$0.cancel()};tasks=[];searchTask=nil}
    static let base=URL(string:"http://127.0.0.1:49285/library/")!
    static let playerHosts = ["vidlink.pro", "vidsrc.sh", "vidsrc.me", "vidsrc.dev", "vidsrc.cc", "embed.su", "vidsrc.icu", "autoembed.cc", "vidsrc.to", "stellarconductornexus.com", "keepfast.st"]
    static func permits(_ url:URL?)->Bool{
        guard let url,url.scheme=="https",url.port==nil,url.password==nil,url.user==nil,let host=url.host?.lowercased() else{return false}
        return playerHosts.contains(host)
    }
    var initial=false
    private let historyKey="screen.watchHistory.v1"
    private let session:URLSession
    private var tasks=[URLSessionDataTask]()
    private var key=""
    var history:[Object] {UserDefaults.standard.array(forKey:historyKey) as? [Object] ?? []}
    init(){
        let config=URLSessionConfiguration.ephemeral
        config.urlCache=nil
        config.httpCookieStorage=nil
        config.timeoutIntervalForRequest=20
        config.timeoutIntervalForResource=25
        session=URLSession(configuration:config,delegate:NoRedirects(),delegateQueue:.main)
    }
    func stop(){cancelDownloads();key=""}
    func forgetAccess(){stop();cache.reset()}
    func clear(){cache.reset();UserDefaults.standard.removeObject(forKey:historyKey)}
    func open(_ web:WKWebView){
        guard let file=Bundle.main.url(forResource:"Cinema",withExtension:"html"),
              let html=try? String(contentsOf:file,encoding:.utf8),
              let overlayURL=Bundle.main.url(forResource:"PlayerOverlays",withExtension:"js"),
              let overlay=try? String(contentsOf:overlayURL,encoding:.utf8),
              let guardURL=Bundle.main.url(forResource:"SportsGuard",withExtension:"js"),
              let script=try? String(contentsOf:guardURL,encoding:.utf8) else{return}
        let controller=web.configuration.userContentController
        controller.removeAllUserScripts()
        (web.navigationDelegate as? Launcher)?.installInput(controller)
        controller.addUserScript(WKUserScript(source:overlay,injectionTime:.atDocumentStart,forMainFrameOnly:false,in:.defaultClient))
        controller.addUserScript(WKUserScript(source:script,injectionTime:.atDocumentStart,forMainFrameOnly:false,in:.page))
        // Supplement documented events with HTML media timing where WebKit exposes it.
        let telemetry = """
        (() => {
          if(top===window || !\(Self.playerHosts.description).includes(location.hostname))return;
          let last=0,started=false;
          document.addEventListener('loadedmetadata',e=>{
            const v=e.target;
            if(v instanceof HTMLVideoElement && Number.isFinite(v.duration) && v.duration>90)
              window.webkit.messageHandlers.clockTick.postMessage('metadata')
          },true);
          // Start only the first full-length video on a new player load.
          // A pause, seek or replay belongs to the viewer.
          document.addEventListener('playing',e=>{if(e.target instanceof HTMLVideoElement)started=true},true);
          document.addEventListener('canplay',e=>{
            const v=e.target;
            if(started||!(v instanceof HTMLVideoElement)||!Number.isFinite(v.duration)||v.duration<90||!v.videoWidth)return;
            started=true;
            if(v.paused&&!v.ended)v.play().catch(()=>{});
          },true);
          function report(ev){
            const v=ev.target;
            if(!(v instanceof HTMLVideoElement)||!Number.isFinite(v.duration)||v.duration<90||v.currentTime<1||!v.videoWidth)return;
            if(ev.type==='timeupdate'&&Date.now()-last<4000)return;
            last=Date.now();
            window.webkit.messageHandlers.clockTick.postMessage([v.currentTime,v.duration,ev.type==='ended',ev.type==='pause']);
          }
          ['timeupdate','pause','ended'].forEach(name=>document.addEventListener(name,report,true))
        })()
        """
        controller.addUserScript(WKUserScript(source:telemetry,injectionTime:.atDocumentStart,forMainFrameOnly:false,in:.defaultClient))
        let playerRules=Self.playerHosts.map{ host in
            let escaped=host.replacingOccurrences(of:".",with:"[.]")
            return #"{"trigger":{"url-filter":"^https://\#(escaped)/","resource-type":["script"]},"action":{"type":"ignore-previous-rules"}}"#
        }.joined(separator:",")
        let rules = #"""
        [
          {"trigger":{"url-filter":".*","resource-type":["script"]},"action":{"type":"block"}},
          \#(playerRules),
          {"trigger":{"url-filter":"^https://cdn[.]jwplayer[.]com/","resource-type":["script"]},"action":{"type":"ignore-previous-rules"}},
          {"trigger":{"url-filter":"^https://cdn[.]jsdelivr[.]net/","resource-type":["script"]},"action":{"type":"ignore-previous-rules"}},
          {"trigger":{"url-filter":"^https://cdnjs[.]cloudflare[.]com/","resource-type":["script"]},"action":{"type":"ignore-previous-rules"}},
          {"trigger":{"url-filter":"^https://([^/]+[.])?histats[.]com/"},"action":{"type":"block"}},
          {"trigger":{"url-filter":"^https://([^/]+[.])?usrpubtrck[.]com/"},"action":{"type":"block"}},
          {"trigger":{"url-filter":"^https://([^/]+[.])?yamaexchange[.]com/"},"action":{"type":"block"}},
          {"trigger":{"url-filter":"^https://([^/]+[.])?intellipopup[.]com/"},"action":{"type":"block"}},
          {"trigger":{"url-filter":"^https://([^/]+[.])?clarity[.]ms/"},"action":{"type":"block"}},
          {"trigger":{"url-filter":"^https://([^/]+[.])?mc[.]yandex[.]ru/"},"action":{"type":"block"}},
          {"trigger":{"url-filter":"^https://"},"action":{"type":"css-display-none","selector":"[data-ad-slot],.popup-ad,.ad-overlay,.ad-banner"}}
        ]
        """#
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier:"CinemaProtection2",encodedContentRuleList:rules){[weak self,weak web] filter,_ in
            guard let self,let web else{return}
            guard let filter else {
                if let launcher=web.navigationDelegate as? Launcher, launcher.viewer===web {
                    launcher.note.stringValue="Player protection unavailable · Return to Apps"
                    launcher.note.isHidden=false
                }
                return
            }
            controller.add(filter)
            self.initial=true
            web.loadHTMLString(html,baseURL:Self.base)
        }
    }
    func handle(_ input:Object,web:WKWebView){
        guard let op=input["op"] as? String else{return}
        if op=="refreshLibrary"{cache.reset();return}
        if op=="cancelSearch"{searchTask?.cancel();searchTask=nil;return}
        if op=="cancelCatalogue"{cancelDownloads();return}
        if op=="history",let items=input["items"] as? [Object],items.count<=100,
           PropertyListSerialization.propertyList(items,isValidFor:.binary),let data=try? JSONSerialization.data(withJSONObject:items),data.count<650000{
            UserDefaults.standard.set(items,forKey:historyKey);return
        }
        guard op=="fetch",let n=input["request"] as? Int,let path=input["path"] as? String,
              path.range(of:"^(trending/(movie|tv)/week|(movie|tv)/(popular|top_rated|now_playing|on_the_air|[0-9]+)|tv/[0-9]+/season/[0-9]+|search/multi|discover/(movie|tv))$",options:.regularExpression) != nil else{return}
        func reply(_ value:Object) {
            web.callAsyncJavaScript("receive(number,value)",arguments:["number":n,"value":value],in:nil,in:.page,completionHandler:nil)
        }
        if key.isEmpty {key=EmbeddedAccess.value("CinemaAccess") ?? ""}
        guard !key.isEmpty else{reply(["error":"The catalogue is unavailable on this Mac."]);return}
        var components=URLComponents(string:"https://api.themoviedb.org/3/"+path)!
        var params=["language":"en-GB","include_adult":"false"]
        if let query=input["query"] as? String {params["query"]=String(query.prefix(120))}
        if let page=input["page"] as? Int{params["page"]=String(max(1,min(page,500)))}
        if let genre=input["genre"] as? Int {params["with_genres"]=String(genre)}
        let lookup=path+"?"+params.keys.sorted().map{$0+"="+(params[$0] ?? "")}.joined(separator:"&")
        let searching=path=="search/multi"
        if searching {searchTask?.cancel();searchTask=nil}
        if let value=cache.lookup(lookup){reply(value);return}
        params["api_key"]=key
        components.queryItems=params.map{URLQueryItem(name:$0.key,value:$0.value)}
        guard let url=components.url else{return}
        var request=URLRequest(url:url)
        request.setValue("on",forHTTPHeaderField:"Save-Data")
        let task=session.dataTask(with:request){[weak self] data,r,err in
            guard let self,!self.key.isEmpty,(err as? URLError)?.code != .cancelled else{return}
            guard (r as? HTTPURLResponse)?.statusCode==200,let data,
                  let json=try? JSONSerialization.jsonObject(with:data) as? Object else{
                reply(["error":"Couldn’t load titles. Check your connection and try again."]);return
            }
            self.cache.store(lookup,data,searching ? 60 : 900)
            reply(json)
        }
        tasks.removeAll{$0.state == .completed}
        if searching {searchTask=task}
        tasks.append(task);task.resume()
    }
}
