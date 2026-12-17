import UniformTypeIdentifiers
import SQLite3
import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  private var completion: FlutterResult?
  private var temporary: URL?
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    _ = sqlite3_libversion_number()
    let channel = FlutterMethodChannel(name: "crimpquest/files", binaryMessenger: engineBridge.applicationRegistrar.messenger())
    channel.setMethodCallHandler { [weak self] call, result in
      self?.pick(call, result)
    }
  }
}

extension AppDelegate: UIDocumentPickerDelegate {
  private func pick(_ call: FlutterMethodCall, _ result: @escaping FlutterResult) {
    guard completion == nil,
          let root = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
            .first(where: { $0.activationState == .foregroundActive })?.keyWindow?.rootViewController,
          root.presentedViewController == nil else {
      result(FlutterError(code: "busy", message: "Picker unavailable", details: nil))
      return
    }
    let picker: UIDocumentPickerViewController
    if call.method == "export", let text = call.arguments as? String {
      let file = FileManager.default.temporaryDirectory
        .appendingPathComponent("CrimpQuest-\(Int(Date().timeIntervalSince1970)).json")
      do {
        try text.write(to: file, atomically: true, encoding: .utf8)
        temporary = file
        picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
      } catch {
        result(FlutterError(code: "write", message: "Backup failed", details: nil))
        return
      }
    } else if call.method == "importCsv" {
      picker = UIDocumentPickerViewController(forOpeningContentTypes: [.commaSeparatedText, .plainText], asCopy: true)
    } else if call.method == "import" {
      picker = UIDocumentPickerViewController(forOpeningContentTypes: [.json], asCopy: true)
    } else {
      result(FlutterMethodNotImplemented)
      return
    }
    completion = result
    picker.delegate = self
    root.present(picker, animated: true)
  }

  private func finishPicker(_ value: Any?) {
    if let temporary { try? FileManager.default.removeItem(at: temporary) }
    temporary = nil
    let callback = completion
    completion = nil
    callback?(value)
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    finishPicker(nil)
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    if temporary != nil {
      finishPicker(true)
    } else if let file = urls.first, let text = try? String(contentsOf: file, encoding: .utf8) {
      finishPicker(text)
    } else {
      finishPicker(FlutterError(code: "read", message: "Cannot read backup", details: nil))
    }
  }
}
