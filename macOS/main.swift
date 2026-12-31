import Cocoa
import WebKit

struct Service {
    let id: String
    let name: String
    let start: String
    let hosts: Set<String>
    init(_ id: String, _ name: String, _ start: String, _ hosts: Set<String>) {
        self.id = id; self.name = name; self.start = start; self.hosts = hosts
    }
    func permits(_ url: URL?) -> Bool {
        guard let url, url.scheme == "https", let host = url.host?.lowercased(), hosts.contains(host),
              url.user == nil, url.password == nil, (url.port ?? 443) == 443 else { return false }
        if id=="prime" && host.contains("amazon.") {return ["/ap/","/gp/video/","/auth/","/gp/redirect/"].contains(where:url.path.hasPrefix)}
        return true
    }
}
let catalog = [
    Service("movie","Movies","",[]),
    Service("tv","TV Shows","",[]),
    Service("sports","Sports","",[]),
    Service("crunchyroll","Crunchyroll","https://www.crunchyroll.com/",["crunchyroll.com","www.crunchyroll.com","sso.crunchyroll.com"]),
    Service("youtube","YouTube","https://m.youtube.com/",["www.youtube.com","youtube.com","m.youtube.com","consent.youtube.com","accounts.google.com","accounts.youtube.com","consent.google.com","myaccount.google.com"]),
    Service("netflix","Netflix","https://www.netflix.com/gb/",["www.netflix.com","netflix.com"]),
    Service("prime","Prime Video","https://www.primevideo.com/",["www.primevideo.com","primevideo.com","www.amazon.co.uk","www.amazon.com","amazon.co.uk","amazon.com"]),
    Service("disney","Disney+","https://www.disneyplus.com/en-gb",["www.disneyplus.com","disneyplus.com","login.disney.com","auth.disney.com","my.disney.com"]),
    Service("wifi","Wi-Fi","",[])
]
let testing = CommandLine.arguments.contains("--check")
let live = CommandLine.arguments.contains("--check-sites")
let checking = testing || live
final class Viewer: WKWebView {
    override func willOpenMenu(_ menu: NSMenu, with event: NSEvent) { menu.removeAllItems() }
    override func otherMouseDown(with event: NSEvent) {
        if event.buttonNumber == 3 { NSApp.sendAction(#selector(Launcher.home), to: NSApp.delegate, from: self) }
    }
}
final class Launcher: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    var initialSportsLoad=false

    var inCinema:Bool {current?.id=="movie" || current?.id=="tv"}
    var inLocal:Bool {inCinema || current?.id=="sports"}
    let cinema=Cinema()
    let titleTools=NSTitlebarAccessoryViewController()
    var savedStores=[String:WKWebsiteDataStore]()
    func store(_ id:String)->WKWebsiteDataStore {
        if checking || id=="sports" {return .nonPersistent()}
        let name = ["movie","tv"].contains(id) ? "cinema" : id
        if let value=savedStores[name]{return value}
        // Keep storage IDs stable across changes to the tile order.
        let suffix = ["cinema":1,"youtube":2,"prime":3,"netflix":4,"disney":6,"crunchyroll":7][name]!
        let data=WKWebsiteDataStore(forIdentifier:UUID(uuidString:"29e8de12-e18d-4698-856e-75342fb8810"+String(suffix))!)
        savedStores[name]=data
        return data
    }
    private var clearStrip:NSView?
    @objc func cancelClear(){
        clearStrip?.removeFromSuperview()
        clearStrip=nil
    }
    @objc func clearCurrent(){
        guard let service=current,service.id != "sports",let area=window.contentView,clearStrip==nil else{return}
        let strip=NSView(frame:NSRect(x:0,y:0,width:area.bounds.width,height:66))
        strip.autoresizingMask=[.width,.maxYMargin]
        strip.wantsLayer=true
        strip.layer?.backgroundColor=NSColor(srgbRed:0.09,green:0.10,blue:0.12,alpha:1).cgColor
        let warning=NSTextField(labelWithString:inCinema ? "Clear watch history and playback positions?" : "Clear sign-in and site data for "+service.name+"?")
        warning.frame=NSRect(x:22,y:21,width:max(360,area.bounds.width-264),height:24)
        warning.autoresizingMask=[.width]
        warning.font = .systemFont(ofSize:16,weight:.medium)
        strip.addSubview(warning)
        for (i,pair) in [("Cancel",#selector(cancelClear)),("Clear",#selector(confirmClear))].enumerated(){
            let button=NSButton(title:pair.0,target:self,action:pair.1)
            button.bezelStyle = .rounded
            button.controlSize = .large
            button.frame=NSRect(x:Int(area.bounds.width)-226+i*104,y:13,width:102,height:40)
            button.autoresizingMask=[.minXMargin]
            strip.addSubview(button)
        }
        area.addSubview(strip)
        clearStrip=strip
    }
    @objc func confirmClear(){
        guard clearStrip != nil,let service=current,service.id != "sports" else{return}
        cancelClear()
        if inCinema {cinema.clear()}
        let data=store(service.id)
        home()
        data.removeData(ofTypes:WKWebsiteDataStore.allWebsiteDataTypes(),modifiedSince:.distantPast,completionHandler:{})
    }
    func installInput(_ controller: WKUserContentController){
        guard let file=Bundle.main.url(forResource:"InputPanel",withExtension:"js"),
              let code=try? String(contentsOf:file,encoding:.utf8) else{return}
        controller.addUserScript(WKUserScript(source:code,injectionTime:.atDocumentStart,forMainFrameOnly:true,in:.defaultClient))
    }
    func backOrDismiss(_ fallback:@escaping ()->Void){
        if clearStrip != nil {cancelClear();return}
        guard let v=viewer else{return}
        v.evaluateJavaScript("window.dismissInput?.() === true",in:nil,in:.defaultClient){[weak self,weak v] result in
            guard let v,self?.viewer===v else{return}
            if case .success(let dismissed)=result,dismissed as? Bool==true{return}
            fallback()
        }
    }
    @objc func goBack(){
        backOrDismiss{[weak self] in self?.backPage()}
    }
    func backPage(){
        if inLocal{viewer?.evaluateJavaScript("back()",completionHandler:nil)}
        else if viewer?.canGoBack==true{viewer?.goBack()}else{home()}
    }
    @objc func chromeLogin(){
        guard current?.id=="youtube",let chrome=NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.google.Chrome") else{return}
        let path=FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("Entertainment/YouTube",isDirectory:true)
        let launch=NSWorkspace.OpenConfiguration()
        launch.arguments=["--user-data-dir="+path.path,"--app=https://www.youtube.com/","--no-first-run","--no-default-browser-check","--window-size=1100,720"]
        launch.createsNewApplicationInstance=true
        NSWorkspace.shared.openApplication(at:chrome,configuration:launch){app,error in
            DispatchQueue.main.async{if app != nil {UserDefaults.standard.set(true,forKey:"YouTubeInChrome");if self.current?.id=="youtube"{self.home()}}}
        }
    }
    @objc func internalYouTube(){UserDefaults.standard.removeObject(forKey:"YouTubeInChrome")}
    let youtubeChrome=NSMenuItem(title:"Use Chrome for YouTube sign-in",action:#selector(chromeLogin),keyEquivalent:"")
    
    let sports=SportsAPI()
    var window: NSWindow!
    var menu: Viewer!
    var current: Service?
    var viewer: Viewer?
    var bar = NSView()
    var note = NSTextField(labelWithString:"")
    var count = 0
    var started = false
    var finished = false
    var status = 0
    func applicationDidFinishLaunching(_ notification: Notification) {
        let appMenu = NSMenu()
        let root = appMenu.addItem(withTitle:"Entertainment",action:nil,keyEquivalent:"")
        let options = NSMenu()
        options.addItem(withTitle:"Apps",action:#selector(home),keyEquivalent:"h").keyEquivalentModifierMask=[.command,.shift]
        options.addItem(withTitle:"Reload",action:#selector(reloadService),keyEquivalent:"r")
        options.addItem(withTitle:"Clear current app data…",action:#selector(clearCurrent),keyEquivalent:"")
        options.addItem(withTitle:"Movies and TV Shows key…",action:#selector(editCinemaKey),keyEquivalent:"")
        options.addItem(withTitle:"Sports key…",action:#selector(editSportsKey),keyEquivalent:"")
        options.addItem(youtubeChrome)
        options.addItem(withTitle:"Open YouTube inside Entertainment",action:#selector(internalYouTube),keyEquivalent:"")
        options.addItem(.separator())
        options.addItem(withTitle:"Quit Entertainment",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        root.submenu = options
        let editItem=appMenu.addItem(withTitle:"Edit",action:nil,keyEquivalent:"")
        let edit=NSMenu(title:"Edit")
        for (name,action,shortcut) in [("Undo","undo:","z"),("Cut","cut:","x"),("Copy","copy:","c"),("Paste","paste:","v"),("Select All","selectAll:","a")]{
            edit.addItem(withTitle:name,action:Selector(action),keyEquivalent:shortcut)
        }
        editItem.submenu=edit
        NSApp.mainMenu = appMenu
        let size = NSSize(width:1160,height:650)
        window = NSWindow(contentRect:NSRect(origin:.zero,size:size),styleMask:[.titled,.resizable,.closable,.miniaturizable],backing:.buffered,defer:false)
        window.title = "Entertainment"
        window.titlebarAppearsTransparent=true
        window.titleVisibility = .hidden
        window.titlebarSeparatorStyle = .none
        window.appearance = NSAppearance(named:.darkAqua)
        window.backgroundColor = NSColor(srgbRed:0.035,green:0.039,blue:0.05,alpha:1)
        window.minSize = NSSize(width:720,height:415)
        window.isReleasedWhenClosed = false
        NotificationCenter.default.addObserver(self,selector:#selector(suspendHiddenPlayer(_:)),name:NSWindow.didMiniaturizeNotification,object:window)
        NotificationCenter.default.addObserver(self,selector:#selector(suspendHiddenPlayer(_:)),name:NSApplication.didHideNotification,object:NSApp)
        window.center()
        let container = window.contentView!
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self,name:"openApp")
        menu = Viewer(frame:container.bounds,configuration:config)
        menu.autoresizingMask = [.width,.height]
        container.addSubview(menu)
        menu.navigationDelegate = self
        let file = Bundle.main.url(forResource:"Menu",withExtension:"html")!
        menu.loadFileURL(file,allowingReadAccessTo:file)
        bar.frame=NSRect(x:0,y:0,width:242,height:28)
        for (i,item) in [("‹ Apps",#selector(home)),("Back",#selector(goBack)),("Reload",#selector(reloadService))].enumerated(){
            let button=NSButton(title:item.0,target:self,action:item.1)
            button.frame=NSRect(x:i*79,y:1,width:78,height:26)
            button.isBordered=false
            bar.addSubview(button)
        }
        titleTools.view=bar
        titleTools.layoutAttribute = .right
        window.addTitlebarAccessoryViewController(titleTools)
        bar.isHidden=true
        youtubeChrome.isHidden=true
        NSEvent.addLocalMonitorForEvents(matching:.keyDown) { [weak self] e in
            if self?.window.attachedSheet != nil {return e}
            if e.keyCode == 53 || (e.keyCode == 33 && e.modifierFlags.contains(.command)) {
                self?.backOrDismiss{[weak self] in
                    if self?.inLocal==true{self?.backPage()}else{self?.home()}
                }
                return nil
            }
            return e
        }
        if !checking {
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps:true)
            window.makeFirstResponder(menu)
        } else {
            window.setFrameOrigin(NSPoint(x:-4200,y:-3600))
            window.orderBack(nil)
            for service in catalog where !service.start.isEmpty {
                precondition(service.permits(URL(string:service.start)))
                for bad in ["https://example.com","https://www.youtube.com.example.com","http://www.youtube.com","file:///","mailto:test@example.com","https://www.youtube.com:8888/"] {
                    precondition(!service.permits(URL(string:bad)))
                }
            }
            DispatchQueue.main.asyncAfter(deadline:.now()+355) { exit(2) }
        }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    @objc private func suspendHiddenPlayer(_ notification:Notification){
        guard let viewer else{return}
        viewer.pauseAllMediaPlayback(completionHandler:nil)
        // A paused live iframe can keep buffering. Detach it when the app is hidden.
        if inCinema{viewer.evaluateJavaScript("if(active){stopPlayer(false);resumeMenu=true}",completionHandler:nil)}
        else if current?.id=="sports"{viewer.evaluateJavaScript("if(state==='player')showList()",completionHandler:nil)}
    }
    func applicationDidResignActive(_ notification: Notification) {
        viewer?.pauseAllMediaPlayback(completionHandler:nil)
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        // Some embedded players ignore URL offsets. Seek once if this is the same cut.
        if message.name=="clockTick",inCinema,let v=viewer,message.webView === v,!message.frameInfo.isMainFrame,
           Cinema.permits(message.frameInfo.request.url),message.body as? String=="metadata" {
            let frame=message.frameInfo
            v.evaluateJavaScript("active ? [active.resumeAt,active.resumeLength] : []"){[weak v,weak self] value,_ in
                guard let v,self?.viewer===v,let pair=value as? [NSNumber],pair.count==2,
                      pair[0].doubleValue>3,pair[1].doubleValue>90 else{return}
                let seek="""
                const video=Array.from(document.querySelectorAll('video')).find(v=>Math.abs(v.duration-length)<6);
                if(video && video.currentTime<2 && position<video.duration-10 && !video.ended){
                    video.currentTime=position;
                }
                """
                v.callAsyncJavaScript(seek,arguments:["position":pair[0],"length":pair[1]],in:frame,in:.defaultClient,completionHandler:nil)
            }
            return
        }
        if message.name=="clockTick",inCinema,let v=viewer,message.webView === v,!message.frameInfo.isMainFrame,
           Cinema.permits(message.frameInfo.request.url),let values=message.body as? [Any],values.count==4,
           let t=values[0] as? Double,let d=values[1] as? Double,let end=values[2] as? Bool,let paused=values[3] as? Bool{
            v.callAsyncJavaScript("videoTick(t,d,end,paused)",arguments:["t":t,"d":d,"end":end,"paused":paused],in:nil,in:.page,completionHandler:nil)
            return
        }
        if message.name=="cinema",let v=viewer,message.webView === v,inCinema,message.frameInfo.isMainFrame,let data=message.body as? Object {
            if data["op"] as? String=="home"{home();return}
            cinema.handle(data,web:v);return
        }
        if message.name=="sports",let v=viewer,message.webView === v,current?.id=="sports",message.frameInfo.isMainFrame,let data=message.body as? Object {
            sportsMessage(data,v);return
        }
        guard message.webView === menu, message.frameInfo.isMainFrame, current == nil,
              let id = message.body as? String, let service = catalog.first(where: { $0.id == id }) else { return }
        guard window.attachedSheet == nil else{return}
        if !checking,["movie","tv","sports"].contains(id) {
            let name=id=="sports" ? "SportsAccess" : "CinemaAccess"
            if EmbeddedAccess.value(name)==nil {requestKey(name,then:service);return}
        }
        launch(service)
    }
    @objc func editCinemaKey(){ requestKey("CinemaAccess") }
    @objc func editSportsKey(){ requestKey("SportsAccess") }
    func requestKey(_ name:String,then service:Service?=nil,error:String?=nil){
        guard window.attachedSheet==nil else{return}
        let isSports=name=="SportsAccess"
        let alert=NSAlert()
        alert.messageText=isSports ? "Sports" : "Movies and TV Shows"
        alert.informativeText=error ?? (isSports ? "Enter your Sports API key. This Mac will remember it in Keychain." : "Enter your 32-character TMDB v3 API key. Movies and TV Shows share this key in Keychain.")
        let input=NSSecureTextField(frame:NSRect(x:0,y:0,width:320,height:30))
        input.placeholderString=isSports ? "Sports API key" : "TMDB v3 API key"
        input.setAccessibilityLabel(input.placeholderString)
        alert.accessoryView=input
        alert.addButton(withTitle:service==nil ? "Save" : "Save and open")
        alert.addButton(withTitle:"Cancel").keyEquivalent="\u{1b}"
        alert.window.initialFirstResponder=input
        alert.beginSheetModal(for:window){ [weak self] result in
            let key=input.stringValue.trimmingCharacters(in:.whitespacesAndNewlines)
            input.stringValue=""
            guard let self,result == .alertFirstButtonReturn else{return}
            let rule=isSports ? "^[A-Za-z0-9_-]{16,160}$" : "^[A-Fa-f0-9]{32}$"
            let problem:String?
            if key.range(of:rule,options:.regularExpression)==nil {
                problem=isSports ? "Use 16 to 160 letters, numbers, hyphens or underscores." : "Enter the 32-character TMDB v3 API key."
            }else if !EmbeddedAccess.store(name,isSports ? key : key.lowercased()){
                problem="Could not save to Keychain. Check access and try again."
            }else{problem=nil}
            DispatchQueue.main.async{
                if let problem { self.requestKey(name,then:service,error:problem);return }
                self.home()
                if isSports {self.sports.forget()}else{self.cinema.forgetAccess()}
                if let service {self.launch(service)}
            }
        }
        alert.window.makeFirstResponder(input)
    }
    func launch(_ service:Service) {
        // Only explicit launcher actions can open a system application. Never
        // accept a URL from a page, embedded frame or redirect for this handoff.
        if service.id=="wifi" {
            if checking { current=service;advance("network settings shortcut");current=nil;return }
            if let url=URL(string:"x-apple.systempreferences:com.apple.wifi-settings-extension"),
               NSWorkspace.shared.open(url) {return}
            if let settings=NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.apple.systempreferences"){NSWorkspace.shared.open(settings)}
            return
        }
        if !checking,["netflix","prime","disney","crunchyroll"].contains(service.id),
           let url=URL(string:service.start),service.permits(url),
           let safari=NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.apple.Safari"){
            NSWorkspace.shared.open([url],withApplicationAt:safari,configuration:NSWorkspace.OpenConfiguration()){_,error in
                if error != nil {DispatchQueue.main.async{NSWorkspace.shared.open(url)}}
            }
            return
        }
        current = service
        menu.isHidden = true
        bar.isHidden = inLocal
        youtubeChrome.isHidden = service.id != "youtube"
        if service.id=="youtube", !checking, UserDefaults.standard.bool(forKey:"YouTubeInChrome"), NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.google.Chrome") != nil {
            current=nil; menu.isHidden=false;bar.isHidden=true;youtubeChrome.isHidden=true
            current=service;chromeLogin();current=nil
            return
        }
        let config = WKWebViewConfiguration()
        config.websiteDataStore = store(service.id)
        config.preferences.isElementFullscreenEnabled = true
        if inCinema {
            config.userContentController.add(self,name:"cinema")
            config.userContentController.add(self,contentWorld:.defaultClient,name:"clockTick")
        }
        if !inLocal {
            installInput(config.userContentController)
            config.defaultWebpagePreferences.preferredContentMode = .mobile
        }
        if service.id=="sports"{
            config.userContentController.add(self,name:"sports")
        }
        config.mediaTypesRequiringUserActionForPlayback = inLocal ? [] : .all
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.allowsAirPlayForMediaPlayback = false
        let bounds = window.contentView!.bounds
        let v = Viewer(frame:NSRect(x:0,y:0,width:bounds.width,height:bounds.height),configuration:config)
        v.autoresizingMask = [.width,.height]
        v.navigationDelegate = self
        v.uiDelegate = self
        v.allowsBackForwardNavigationGestures = false
        note.isHidden=true
        viewer = v
        window.contentView!.addSubview(v)
        note.frame=NSRect(x:18,y:16,width:340,height:28)
        note.font = .systemFont(ofSize:14,weight:.medium)
        note.alignment = .center
        note.textColor = .white
        note.drawsBackground=true
        note.backgroundColor=NSColor.black.withAlphaComponent(0.85)
        window.contentView!.addSubview(note)
        window.makeFirstResponder(v)
        if checking {
            precondition(current?.id == catalog[count].id && menu.isHidden && bar.isHidden==inLocal)
            if testing { advance("selected"); return }
            status = 0
            DispatchQueue.main.asyncAfter(deadline:.now()+60) { [weak v] in
                if let v, self.viewer === v { self.advance("timeout, status \(self.status)") }
            }
        }
        if inCinema {cinema.open(v)}else if service.id=="sports"{openSports(v)}else{reloadService()}
    }
    @objc func reloadService() {
        if inCinema,let v=viewer{
            v.evaluateJavaScript("reload()"){ [weak self,weak v] _,error in
                if error != nil,let self,let v,self.viewer===v {self.cinema.open(v)}
            }
            return
        }
        if current?.id=="sports",let v=viewer {
            v.evaluateJavaScript("reload()"){ [weak self,weak v] _,err in
                if err != nil,let v,self?.viewer === v {self?.openSports(v)}
            }
            return
        }
        guard let service = current, let url = URL(string:service.start), service.permits(url) else { return }
        note.isHidden=true
        if let v=viewer,service.permits(v.url){v.reload()}else{viewer?.load(URLRequest(url:url,timeoutInterval:55))}
    }
    @objc func home() {
        cancelClear()
        guard let v = viewer else { return }
        youtubeChrome.isHidden=true
        cinema.stop()
        v.configuration.userContentController.removeScriptMessageHandler(forName:"cinema")
        v.configuration.userContentController.removeScriptMessageHandler(forName:"clockTick",contentWorld:.defaultClient)
        sports.stop()
        v.configuration.userContentController.removeScriptMessageHandler(forName:"sports")
        viewer = nil; current = nil
        v.navigationDelegate = nil; v.uiDelegate = nil
        v.pauseAllMediaPlayback(completionHandler:nil)
        v.stopLoading()
        note.removeFromSuperview()
        v.removeFromSuperview()
        bar.isHidden = true; menu.isHidden = false
        window.makeFirstResponder(menu)
        menu.evaluateJavaScript("choose(current); void 0",completionHandler:nil)
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if webView === menu {
            decisionHandler(action.request.url == Bundle.main.url(forResource:"Menu",withExtension:"html") ? .allow : .cancel)
            return
        }
        guard webView === viewer, let service = current else { decisionHandler(.cancel); return }
        if inCinema {
            guard let frame=action.targetFrame,!action.shouldPerformDownload,action.request.httpMethod=="GET",action.navigationType == .other else{decisionHandler(.cancel);return}
            let allowed=frame.isMainFrame ? (cinema.initial && action.request.url==Cinema.base) : Cinema.permits(action.request.url)
            if frame.isMainFrame && allowed {cinema.initial=false}
            decisionHandler(allowed ? .allow : .cancel);return
        }
        if service.id=="sports" {
            // No new targets, downloads, link navigation, forms or external apps,
            // even if the request originated from a genuine tap in a player.
            guard let frame=action.targetFrame, !action.shouldPerformDownload,
                  action.navigationType == .other, action.request.httpMethod=="GET"
            else { decisionHandler(.cancel);return }
            let url=action.request.url
            let allowed=frame.isMainFrame ? (initialSportsLoad && url==Self.sportsBase) : SportsAPI.allowedFrame(url)
            if frame.isMainFrame && allowed { initialSportsLoad=false }
            decisionHandler(allowed ? .allow : .cancel);return
        }
        guard let frame = action.targetFrame, !action.shouldPerformDownload else {
            note.stringValue = "New windows and downloads are off"
            decisionHandler(.cancel); return
        }
        let url = action.request.url
        if frame.isMainFrame {
            if !service.permits(url) {
                note.stringValue = "Outside \(service.name) · Link blocked"
                decisionHandler(.cancel)
                if action.navigationType == .linkActivated {note.isHidden=false}
                if live { advance("outside service") }
                return
            }
        } else if !["https","about","data","blob"].contains(url?.scheme ?? "") {
            decisionHandler(.cancel); return
        }
        decisionHandler(.allow)
    }
    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if webView === menu { decisionHandler(.allow); return }
        guard webView === viewer else { decisionHandler(.cancel); return }
        if inCinema{
            let ok=response.isForMainFrame ? response.response.url==Cinema.base : Cinema.permits(response.response.url)
            let success=((response.response as? HTTPURLResponse)?.statusCode ?? 200)<400
            decisionHandler(ok && success && response.canShowMIMEType ? .allow : .cancel);return
        }
        if current?.id=="sports" {
            let ok=response.isForMainFrame ? response.response.url==Self.sportsBase : SportsAPI.allowedFrame(response.response.url)
            decisionHandler(ok && response.canShowMIMEType ? .allow : .cancel);return
        }
        if response.isForMainFrame {
            status = (response.response as? HTTPURLResponse)?.statusCode ?? 0
            if current?.permits(response.response.url) != true || !response.canShowMIMEType || status >= 400 {
                note.isHidden=false
                note.stringValue = "Page unavailable · Try Reload"
                decisionHandler(.cancel)
                if live { advance("unavailable, status \(status)") }
                return
            }
        }
        decisionHandler(response.canShowMIMEType ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if webView === menu {
            if !checking && CommandLine.arguments.contains("--sports"){
                webView.evaluateJavaScript("document.getElementById('sports').click()",completionHandler:nil)
            }
            if checking && !started {
                started = true
                if testing {
                    DispatchQueue.main.asyncAfter(deadline:.now()+0.5) {
                        self.menu.takeSnapshot(with:nil) { image, _ in
                            if let data = image?.tiffRepresentation, let png = NSBitmapImageRep(data:data)?.representation(using:.png,properties:[:]) {
                                try? png.write(to:URL(fileURLWithPath:"MenuPreview.png"))
                            }
                            self.checkNext()
                        }
                    }
                } else { checkNext() }
            }
            return
        }
        guard viewer === webView else { return }
        if inCinema{
            let kind=current?.id ?? "movie"
            webView.callAsyncJavaScript("start(kind,historyItems)",arguments:["kind":kind,"historyItems":cinema.history],in:nil,in:.page,completionHandler:nil)
            if live{advance("catalogue")}
            return
        }
        if current?.id=="sports"{
            webView.evaluateJavaScript("start()",completionHandler:nil)
            if live {advance("sports menu")}
            return
        }
        note.isHidden=true
        if live {
            let code = status
            DispatchQueue.main.asyncAfter(deadline:.now()+3) { [weak webView] in
                guard let webView, webView === self.viewer else { return }
                webView.evaluateJavaScript("document.body.innerText.trim().slice(0,90)") { [weak webView] value, _ in
                    guard let webView, webView === self.viewer else { return }
                    self.advance("status \(code), \(webView.title ?? "-"), sample \(value ?? "-")")
                }
            }
        }
    }
    func failed(_ view: WKWebView, _ error: Error) {
        guard view === viewer, (error as NSError).code != NSURLErrorCancelled, (error as NSError).domain != "WebKitErrorDomain" || (error as NSError).code != 102 else { return }
        note.isHidden=false
        note.stringValue = "Couldn’t open this page · Try Reload"
        if live { advance("failed \((error as NSError).code)") }
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(webView,error) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(webView,error) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if webView === viewer {
            if inCinema{cinema.open(webView)}else if current?.id=="sports"{openSports(webView)}else{webView.reload()}
        }
        if webView === menu { menu.reload() }
    }
    func checkNext() {
        if count == catalog.count { print("All selection and return checks passed"); exit(0) }
        menu.evaluateJavaScript("document.getElementById('\(catalog[count].id)').click(); void 0",completionHandler:nil)
    }
    func advance(_ result: String) {
        if finished { return }
        finished = true
        print(catalog[count].name, result)
        fflush(stdout)
        DispatchQueue.main.async {
            self.home()
            precondition(self.viewer == nil && self.current == nil && !self.menu.isHidden && self.bar.isHidden)
            self.menu.evaluateJavaScript("document.querySelector('.current').id") { value, _ in
                precondition((value as? String) == catalog[self.count].id)
                self.count += 1
                self.finished = false
                self.checkNext()
            }
        }
    }
}
if CommandLine.arguments.contains("--link-access"){exit(EmbeddedAccess.link() ? 0 : 1)}
if CommandLine.arguments.contains("--check-access"){
    guard EmbeddedAccess.value() != nil else{exit(1)}
    print("Local sports access verified.")
    exit(0)
}
if CommandLine.arguments.contains("--check-catalogue"){exit(EmbeddedAccess.value("CinemaAccess") != nil ? 0 : 1)}
let app = NSApplication.shared
let delegate = Launcher()
app.delegate = delegate
app.setActivationPolicy(checking ? .accessory : .regular)
app.run()
