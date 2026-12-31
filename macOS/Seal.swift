// Provision the local Mac build. No plaintext key files or command-line secrets.
import Foundation
import CryptoKit
import Darwin
func runTool(_ path:String,_ args:[String],_ input:Data?=nil) throws {
    let child=Process()
    child.executableURL=URL(fileURLWithPath:path)
    child.arguments=args
    let pipe=Pipe()
    child.standardInput=pipe
    try child.run()
    if let data=input {try pipe.fileHandleForWriting.write(contentsOf:data)}
    try pipe.fileHandleForWriting.close()
    child.waitUntilExit()
    guard child.terminationStatus==0 else{exit(1)}
}
let app=URL(fileURLWithPath:CommandLine.arguments[1]).standardizedFileURL
func package(_ name:String,_ text:String)throws -> Data {
    guard text.count>=16,text.count<256,text.utf8.allSatisfy({$0>32 && $0<127}) else{exit(1)}
    let key=SymmetricKey(size:.bits256)
    let identifier=SymmetricKey(size:.bits128).withUnsafeBytes{Data($0)}
    let sealed=try AES.GCM.seal(Data(text.utf8),using:key,authenticating:identifier)
    let destination=app.appendingPathComponent("Contents/Resources/"+name+".bin")
    try (identifier+sealed.combined!).write(to:destination,options:.atomic)
    return key.withUnsafeBytes{Data($0)}
}
func input(_ name:String) -> String{
    if CommandLine.arguments.contains("--pipe"){
        guard isatty(STDIN_FILENO)==0,let line=readLine() else{exit(1)}
        return line.trimmingCharacters(in:.whitespacesAndNewlines)
    }
    guard let pointer=getpass(name+" access key (hidden): ") else{exit(1)}
    return String(cString:pointer).trimmingCharacters(in:.whitespacesAndNewlines)
}
let sport=try package("SportsAccess",input("Sports"))
let cinema=try package("CinemaAccess",input("Library"))
try runTool("/usr/bin/codesign",["--force","--sign","-",app.path])
let exe=app.appendingPathComponent("Contents/MacOS/Entertainment").path
try runTool(exe,["--link-access"],sport)
try runTool(exe,["--link-access","--library"],cinema)
try runTool(exe,["--check-access"])
try runTool(exe,["--check-catalogue"])
