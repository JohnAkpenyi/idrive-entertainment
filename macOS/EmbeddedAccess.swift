import Foundation
import Security
import CryptoKit

enum EmbeddedAccess {
    // Each provisioned build carries a unique identifier and authenticated
    // ciphertext. The corresponding random wrapping key stays in Keychain.
    private static func item(_ file: Data) -> [String:Any] {
        [kSecClass as String:kSecClassGenericPassword,
         kSecAttrService as String:"local.preview.entertainment.access",
         kSecAttrAccount as String:file.prefix(16).base64EncodedString()]
    }
    private static func payload(_ name:String)->Data? {
        guard let file=Bundle.main.url(forResource:name,withExtension:"bin"),
              let data=try? Data(contentsOf:file),data.count>44 else{return nil}
        return data
    }
    private static func open(_ data:Data,using key:Data)->String? {
        guard key.count==32,let box=try? AES.GCM.SealedBox(combined:data.dropFirst(16)),
              let secret=try? AES.GCM.open(box,using:SymmetricKey(data:key),authenticating:data.prefix(16))
        else{return nil}
        return String(data:secret,encoding:.utf8)
    }
    static func link() -> Bool {
        let name=CommandLine.arguments.contains("--library") ? "CinemaAccess" : "SportsAccess"
        guard let data=payload(name) else{return false}
        let key=FileHandle.standardInput.readDataToEndOfFile()
        guard open(data,using:key) != nil else{return false}
        var q=item(data)
        q[kSecAttrLabel as String]=name=="SportsAccess" ? "Entertainment • Sports" : "Entertainment • Library"
        q[kSecValueData as String]=key
        q[kSecAttrAccessible as String]=kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let result=SecItemAdd(q as CFDictionary,nil)
        if result != errSecSuccess {fputs("Keychain setup failed (\(result)).\n",stderr);return false}
        return value(name) != nil
    }
    private static func userItem(_ name:String) -> [String:Any] {
        [kSecClass as String:kSecClassGenericPassword,
         kSecAttrService as String:"local.preview.entertainment.user-access",
         kSecAttrAccount as String:name]
    }
    static func store(_ name:String,_ key:String) -> Bool {
        let query=userItem(name)
        let attrs=[kSecValueData as String:Data(key.utf8) as Any,
                   kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly as Any]
        let status=SecItemAdd(query.merging(attrs){_,v in v} as CFDictionary,nil)
        if status==errSecDuplicateItem {
            return SecItemUpdate(query as CFDictionary,attrs as CFDictionary)==errSecSuccess
        }
        return status==errSecSuccess
    }
    static func value(_ name:String="SportsAccess") -> String? {
        var user=userItem(name)
        user[kSecReturnData as String]=true
        user[kSecMatchLimit as String]=kSecMatchLimitOne
        var record:CFTypeRef?
        if SecItemCopyMatching(user as CFDictionary,&record)==errSecSuccess,let data=record as? Data {
            return String(data:data,encoding:.utf8)
        }
        guard let data=payload(name) else{return nil}
        var q=item(data)
        q[kSecReturnData as String]=true
        q[kSecMatchLimit as String]=kSecMatchLimitOne
        var result:CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary,&result)==errSecSuccess,
              let key=result as? Data else{return nil}
        return open(data,using:key)
    }
}
