import Cocoa
import WebKit
typealias Object = [String:Any]

final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

final class SportsAPI {
    private let cache=ResponseCache()
    private var key = ""

    private var ids = Set<String>()
    private var entitled = Set<String>()
    private var version = 0
    private let session: URLSession
    private var task: URLSessionDataTask?
    init() {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.timeoutIntervalForRequest = 14
        config.timeoutIntervalForResource = 22
        session = URLSession(configuration:config,delegate:NoRedirects(),delegateQueue:.main)
    }
    func stop() {
        key=""
        version += 1
        entitled.removeAll()
        task?.cancel()
        task=nil
        ids.removeAll()
    }
    func forget(){stop();cache.reset()}
    // Resolve access from the account and feed. Only the selected sport consumes
    // a match-list request. No child frame has permission to call this bridge.
    private func query(_ values:[String:String],force:Bool=false,_ done:@escaping(Int,Object?)->Void) {
        version += 1
        let active=version
        task?.cancel();task=nil
        let lookup=values.keys.sorted().map{$0+"="+(values[$0] ?? "")}.joined(separator:"&")
        let seconds:TimeInterval=["account":180.0,"sports":900.0,"matches":30.0][values["type"] ?? ""] ?? 0
        if !force,seconds>0,let value=cache.lookup(lookup){done(200,value);return}
        var parts=URLComponents(string:"https://api.sportsrc.org/v3/")!
        parts.queryItems=values.map{URLQueryItem(name:$0.key,value:$0.value)}
        var request=URLRequest(url:parts.url!)
        request.setValue(key,forHTTPHeaderField:"X-API-KEY")
        request.setValue("application/json",forHTTPHeaderField:"Accept")
        request.setValue("on",forHTTPHeaderField:"Save-Data")
        task=session.dataTask(with:request){ [weak self] data,response,_ in
            guard let self,self.version==active else{return}
            let status=(response as? HTTPURLResponse)?.statusCode ?? 0
            let object=data.flatMap{try? JSONSerialization.jsonObject(with:$0) as? Object}
            if status==200,let data,let object,object["data"] != nil,object["success"] as? Bool != false {
                self.cache.store(lookup,data,seconds)
            }
            done(status,object)
        }
        task?.resume()
    }
    private func catalogue(_ reply:@escaping(Object)->Void) {
        ids.removeAll()
        entitled.removeAll()
        query(["type":"account"]) { [weak self] status,json in
            guard let self else{return}
            if status==401 || status==403 {
                self.forget()
                reply(["error":"Live sports access is unavailable. Please try again later."])
                return
            }
            guard status==200,let info=json?["data"] as? Object,let plan=info["plan"] as? String else{
                reply(["error":"Couldn’t check your access. Try again later."]);return
            }
            self.query(["type":"sports"]) { [weak self] code,feed in
                guard let self else{return}
                let fallback=[["id":"football","name":"Football"]]
                let rows=code==200 ? (feed?["data"] as? [Object] ?? fallback) : fallback
                let paid=["STARTER","PRO","BUSINESS","ENTERPRISE","PREMIUM"].contains(plan.uppercased())
                var choices=[Object]()
                for row in rows {
                    guard let id=row["id"] as? String,let name=row["name"] as? String else{continue}
                    let allowed=id=="football" || paid || (row["premium"] as? Bool)==false
                    if allowed{self.entitled.insert(id)}
                    choices.append(["id":id,"name":name,"allowed":allowed])
                }
                guard !choices.isEmpty else{reply(["error":"The sports list is unavailable. Try Reload."]);return}
                reply(["sports":choices])
            }
        }
    }
    func run(_ message:Object, reply:@escaping(Object)->Void) {
        guard let op=message["op"] as? String else{return}
        if key.isEmpty {key=EmbeddedAccess.value() ?? ""}
        guard !key.isEmpty else{reply(["error":"Sports isn’t set up for this Mac."]);return}
        if op=="catalogue"{if message["force"] as? Bool==true{cache.reset()};catalogue(reply);return}
        let args:[String:String]
        let sport=message["sport"] as? String ?? "football"
        if op=="list",entitled.contains(sport) {
            ids.removeAll()
            args=["type":"matches","sport":sport,"locked":"0","status":"inprogress"]
        } else if op=="detail",let id=message["id"] as? String,ids.contains(id) {
            args=["type":"detail","id":id]
        } else {reply(["error":"Refresh the sports list and choose an available event."]);return}
        query(args,force:message["force"] as? Bool==true){[weak self] status,body in
            guard let self else{return}
            if status==401{
                self.forget();reply(["error":"Live sports access is unavailable. Please try again later."]);return
            }
            if status==403{reply(["error":"This event is unavailable with your current access."]);return}
            if status==429{reply(["error":"You’ve reached the request limit. Try again later."]);return}
            guard status==200,let json=body,json["success"] as? Bool == true else{
                reply(["error":"Couldn’t load live events. Check your connection or try again later."]);return
            }
            if op=="list",let groups=json["data"] as? [Object]{
                let matches=Self.parse(groups,sport:sport)
                self.ids=Set(matches.compactMap{$0["id"] as? String})
                reply(["matches":matches]);return
            }
            if op=="detail",let detail=json["data"] as? Object,let list=detail["sources"] as? [Object],detail["locked"] as? Bool != true {
                var names=Set<String>()
                var options=[[String:String]]()
                for row in list {
                    guard let raw=row["embedUrl"] as? String, Self.allowedFrame(URL(string:raw)),!raw.contains(self.key),
                          let name=(row["source"] as? String)?.uppercased(),name.range(of:"^[A-Z0-9 -]{1,18}$",options:.regularExpression) != nil,names.insert(name).inserted else{continue}
                    options.append(["name":name,"url":raw])
                }
                if !options.isEmpty {
                    // Keep labels stable across switches and fresh player tickets.
                    options.sort { left,right in
                        let a=left["name"] ?? "",b=right["name"] ?? ""
                        if a=="PPV" || b=="PPV" {return a=="PPV" && b != "PPV"}
                        return a<b
                    }
                    let streams=options.enumerated().map { i,row in
                        ["id":String(i+1),"url":row["url"] ?? ""]
                    }
                    let active=streams.firstIndex(where:{$0["id"]==message["source"] as? String}) ?? 0
                    reply(["sources":streams,"active":active]);return
                }
            }
            reply(["error":"There’s no supported stream for this match right now."])
        }
    }
    static func allowedFrame(_ url:URL?)->Bool{
        guard let url, url.scheme=="https", url.host?.lowercased()=="football77.org",
              (url.port ?? 443)==443, url.user==nil, url.password==nil,
              let path=URLComponents(url:url,resolvingAgainstBaseURL:false)?.percentEncodedPath
        else {return false}
        return ["/embed-v3","/embed-v3/","/embed-v3/stream.php"].contains(path)
    }
    static func parse(_ groups:[Object],sport:String)->[Object]{
        var result=[Object]()
        for group in groups{
            guard let league=group["league"] as? Object,league["locked"] as? Bool != true,group["locked"] as? Bool != true,
                  let games=group["matches"] as? [Object] else{continue}
            for game in games {
                guard game["status"] as? String=="inprogress",game["locked"] as? Bool != true,game["has_stream"] as? Bool != false,
                      let id=game["id"] as? String else{continue}
                let names=(game["title"] as? String ?? "").components(separatedBy:" vs ")
                let teams=game["teams"] as? Object
                let score=game["score"] as? Object
                let points=score?["current"] as? Object
                let pair=["home","away"].enumerated().map{ i,side -> Object in
                    let t=teams?[side] as? Object
                    let name=(t?["name"] as? String) ?? (names.count>i ? names[i] : side.capitalized)
                    var color=t?["color"] as? String ?? ""
                    if !color.hasPrefix("#"){color="#"+color}
                    var team:Object=["name":name,"code":t?["code"] as? String ?? String(name.prefix(3)).uppercased(),"color":color]
                    if let n=points?[side] as? Int{team["score"]=n}
                    if let n=points?[side] as? String,let value=Int(n){team["score"]=value}
                    return team
                }
                let namesPresent=pair.allSatisfy{ team in
                    guard let name=team["name"] as? String else{return false}
                    return !["Home","Away",""].contains(name)
                }
                let title=(game["title"] as? String) ?? pair.compactMap{$0["name"] as? String}.joined(separator:" vs ")
                result.append(["teams":namesPresent ? pair : [],"title":title,"league":league["name"] as? String ?? sport.capitalized,"phase":game["status_detail"] as? String ?? "Live","id":id])
            }
        }
        return result
    }
}

extension Launcher {
    // Only bundled HTML may be the top-level Sports document. No local server is needed.
    static let sportsBase=URL(string:"http://127.0.0.1:49285/sports/")!
    func openSports(_ web:WKWebView){
        guard let file=Bundle.main.url(forResource:"Sports",withExtension:"html"),
              let html=try? String(contentsOf:file,encoding:.utf8),
              let overlayURL=Bundle.main.url(forResource:"PlayerOverlays",withExtension:"js"),
              let overlay=try? String(contentsOf:overlayURL,encoding:.utf8),
              let guardURL=Bundle.main.url(forResource:"SportsGuard",withExtension:"js"),
              let script=try? String(contentsOf:guardURL,encoding:.utf8),!script.isEmpty else {
            note.isHidden=false;note.stringValue="Sports protection unavailable"
            return
        }
        note.stringValue="Starting Sports protection…"
        web.configuration.userContentController.removeAllUserScripts()
        installInput(web.configuration.userContentController)
        web.configuration.userContentController.addUserScript(WKUserScript(source:overlay,injectionTime:.atDocumentStart,forMainFrameOnly:false,in:.defaultClient))
        let blocker=WKUserScript(source:script,injectionTime:.atDocumentStart,forMainFrameOnly:false,in:.page)
        web.configuration.userContentController.addUserScript(blocker)
        if let path=Bundle.main.url(forResource:"StartMatch",withExtension:"js"),
           let starter=try? String(contentsOf:path,encoding:.utf8){
            let start=WKUserScript(source:starter,injectionTime:.atDocumentEnd,forMainFrameOnly:false,in:.defaultClient)
            web.configuration.userContentController.addUserScript(start)
        }
        // Stop third-party overlay loaders before they execute, including inside nested frames.
        // Media requests and the player's own scripts remain available.
        let rules = #"""
        [
          {"trigger":{"url-filter":".*","resource-type":["script"]},"action":{"type":"block"}},
          {"trigger":{"url-filter":"^https://football77[.]org/","resource-type":["script"]},"action":{"type":"ignore-previous-rules"}},
          {"trigger":{"url-filter":"^https://cdn[.]jsdelivr[.]net/","resource-type":["script"]},"action":{"type":"ignore-previous-rules"}},
          {"trigger":{"url-filter":"^https?://([^/]+[.])?enteringlacquergiant[.]com/"},"action":{"type":"block"}},
          {"trigger":{"url-filter":"^https?://([^/]+[.])?al5sm[.]com/"},"action":{"type":"block"}},
          {"trigger":{"url-filter":"^https?://([^/]+[.])?histats[.]com/"},"action":{"type":"block"}},
          {"trigger":{"url-filter":"^https://football77[.]org/"},"action":{"type":"css-display-none","selector":"a[target='_blank'],area[target='_blank'],.ad-container,.adsbygoogle,[data-ad-zone],[id^='ad-banner'],[class~='popunder']"}},
          {"trigger":{"url-filter":"^https://football77[.]org/"},"action":{"type":"css-display-none","selector":"iframe[src^='https://']:not([src^='https://football77.org/']),[data-ad-slot],[data-ad-client],.ad-overlay,.popup-ad,.ad-banner"}}
        ]
        """#
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier:"SportsPlayer-v2",encodedContentRuleList:rules) { [weak self,weak web] list,_ in
            guard let self,let web,self.viewer === web else{return}
            guard let list else{
                self.note.isHidden=false;self.note.stringValue="Player protection unavailable · Try Reload"
                return
            }
            web.configuration.userContentController.add(list)
            self.note.isHidden=true
            self.initialSportsLoad=true
            web.loadHTMLString(html,baseURL:Self.sportsBase)
        }
    }
    func sportsMessage(_ body:Object, _ web:WKWebView){
        guard let number=body["request"] as? Int else{return}
        if body["op"] as? String=="home" {home();return}
        sports.run(body){[weak self,weak web] data in
            guard let self,let web,self.viewer === web else{return}
            web.callAsyncJavaScript("handle(id,data)",arguments:["id":number,"data":data],in:nil,in:.page,completionHandler:nil)
        }
    }
    func webView(_ webView: WKWebView,createWebViewWith configuration: WKWebViewConfiguration,for navigationAction: WKNavigationAction,windowFeatures: WKWindowFeatures)->WKWebView? {nil}
    func webView(_ webView:WKWebView,runJavaScriptAlertPanelWithMessage message:String,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping()->Void){completionHandler()}
    func webView(_ webView:WKWebView,runJavaScriptConfirmPanelWithMessage message:String,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping(Bool)->Void){completionHandler(false)}
    func webView(_ webView:WKWebView,runJavaScriptTextInputPanelWithPrompt prompt:String,defaultText:String?,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping(String?)->Void){completionHandler(nil)}
    func webView(_ webView:WKWebView,runOpenPanelWith parameters:WKOpenPanelParameters,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping([URL]?)->Void){completionHandler(nil)}
    func webView(_ webView:WKWebView,requestMediaCapturePermissionFor origin:WKSecurityOrigin,initiatedByFrame frame:WKFrameInfo,type:WKMediaCaptureType,decisionHandler:@escaping(WKPermissionDecision)->Void){decisionHandler(.deny)}
    func webView(_ webView:WKWebView, didReceive challenge:URLAuthenticationChallenge,completionHandler:@escaping(URLSession.AuthChallengeDisposition,URLCredential?)->Void){
        completionHandler(challenge.protectionSpace.authenticationMethod==NSURLAuthenticationMethodServerTrust ? .performDefaultHandling : .cancelAuthenticationChallenge,nil)
    }
}
