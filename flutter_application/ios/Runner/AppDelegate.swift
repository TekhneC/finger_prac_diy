import CoreBluetooth
import AVFAudio
import UniformTypeIdentifiers
import SQLite3
import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  private var completion: FlutterResult?
  private var temporary: URL?
  private var dyno: DynoBridge?
  private let volume = VolumeInput()
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    _ = sqlite3_libversion_number()
    dyno = DynoBridge(engineBridge.applicationRegistrar.messenger())
    FlutterEventChannel(name: "crimpquest/volume", binaryMessenger: engineBridge.applicationRegistrar.messenger())
      .setStreamHandler(volume)
    let channel = FlutterMethodChannel(name: "crimpquest/files", binaryMessenger: engineBridge.applicationRegistrar.messenger())
    channel.setMethodCallHandler { [weak self] call, result in
      self?.pick(call, result)
    }
  }
}

// Observe public output-volume changes only while a simulation is on screen.
// Do not write to system volume or synthesize button presses.
private final class VolumeInput: NSObject, FlutterStreamHandler {
  private let session = AVAudioSession.sharedInstance()
  private var observation: NSKeyValueObservation?
  private var generation = 0

  func onListen(withArguments arguments: Any?, eventSink events: @escaping FlutterEventSink) -> FlutterError? {
    generation += 1
    let token = generation
    do {
      try session.setCategory(.ambient)
      try session.setActive(true)
    } catch {
      events(FlutterError(code: "volume", message: "音量监听不可用", details: nil))
      return nil
    }
    observation = session.observe(\.outputVolume, options: [.old, .new]) { [weak self] _, change in
      guard let old = change.oldValue, let new = change.newValue, old != new else { return }
      DispatchQueue.main.async {
        guard self?.generation == token, UIApplication.shared.applicationState == .active else { return }
        events(new > old ? 1 : -1)
      }
    }
    return nil
  }

  func onCancel(withArguments arguments: Any?) -> FlutterError? {
    generation += 1
    observation?.invalidate()
    observation = nil
    try? session.setActive(false, options: .notifyOthersOnDeactivation)
    return nil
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
    if ["export","exportCsv"].contains(call.method), let text = call.arguments as? String {
      let suffix = call.method == "exportCsv" ? "csv" : "json"
      let file = FileManager.default.temporaryDirectory
        .appendingPathComponent("CrimpQuest-\(Int(Date().timeIntervalSince1970)).\(suffix)")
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

// The firmware advertises the Progressor service. Only connect to a peripheral
// explicitly selected in Flutter, even when several devices advertise nearby.
private final class DynoBridge: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
  private let channel: FlutterMethodChannel
  private var central: CBCentralManager?
  private var devices = [String: CBPeripheral]()
  private var device: CBPeripheral?
  private var control: CBCharacteristic?
  private let service = CBUUID(string: "7e4e1701-1ea6-40c9-9dcc-13d34ffead57")
  private let dataID = CBUUID(string: "7e4e1702-1ea6-40c9-9dcc-13d34ffead57")
  private let controlID = CBUUID(string: "7e4e1703-1ea6-40c9-9dcc-13d34ffead57")
  private var scanning = false

  init(_ messenger: FlutterBinaryMessenger) {
    channel = FlutterMethodChannel(name: "crimpquest/dyno", binaryMessenger: messenger)
    super.init()
    channel.setMethodCallHandler { [weak self] call, result in
      guard let self = self else { result(false); return }
      switch call.method {
      case "scan":
        self.close()
        self.scanning = true
        if let central = self.central {
          self.centralManagerDidUpdateState(central)
        } else {
          self.central = CBCentralManager(delegate: self, queue: nil)
        }
      case "connect":
        guard let key = call.arguments as? String, let selected = self.devices[key],
              self.scanning else { result(false); return }
        self.scanning = false
        self.central?.stopScan()
        self.device = selected
        self.central?.connect(selected)
      case "tare":
        guard let control = self.control, let device = self.device else { result(false); return }
        device.writeValue(Data([0x64]), for: control, type: .withResponse)
      case "close": self.close()
      default: result(FlutterMethodNotImplemented); return
      }
      result(true)
    }
  }

  private func close(_ reason: String? = nil) {
    scanning = false
    central?.stopScan()
    if let p = device {
      if p.state == .connected, let control = control {
        p.writeValue(Data([0x66]), for: control, type: .withoutResponse)
      }
      p.delegate = nil
      central?.cancelPeripheralConnection(p)
    }
    device = nil
    control = nil
    devices.removeAll()
    if let reason = reason { channel.invokeMethod("lost", arguments: reason) }
  }

  func centralManagerDidUpdateState(_ central: CBCentralManager) {
    guard scanning || device != nil else { return }
    switch central.state {
    case .poweredOn:
      if scanning { central.scanForPeripherals(withServices: [service]) }
    case .unknown, .resetting: break
    case .unauthorized: close("请在系统设置中允许使用蓝牙")
    default: close("蓝牙不可用，请检查蓝牙开关")
    }
  }

  func centralManager(_ central: CBCentralManager, didDiscover p: CBPeripheral,
                      advertisementData: [String: Any], rssi RSSI: NSNumber) {
    guard scanning else { return }
    let key = p.identifier.uuidString
    devices[key] = p
    channel.invokeMethod("found", arguments: [key, p.name ?? "指力计"])
  }

  func centralManager(_ central: CBCentralManager, didConnect p: CBPeripheral) {
    guard device === p else { return }
    p.delegate = self
    p.discoverServices([service])
  }

  func centralManager(_ central: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
    if device === p { close("连接失败") }
  }

  func centralManager(_ central: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
    if device === p { close("指力计已断连") }
  }

  func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
    guard device === p else { return }
    guard error == nil, let s = p.services?.first(where: { $0.uuid == service })
      else { close("找不到测力服务"); return }
    p.discoverCharacteristics([dataID, controlID], for: s)
  }

  func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?) {
    guard device === p else { return }
    guard error == nil, let data = s.characteristics?.first(where: { $0.uuid == dataID }),
          let ctrl = s.characteristics?.first(where: { $0.uuid == controlID })
      else { close("缺少测力特征"); return }
    control = ctrl
    p.setNotifyValue(true, for: data)
  }

  func peripheral(_ p: CBPeripheral, didUpdateNotificationStateFor c: CBCharacteristic, error: Error?) {
    guard device === p else { return }
    guard error == nil, c.isNotifying, let ctrl = control else { close("订阅失败"); return }
    p.writeValue(Data([0x65]), for: ctrl, type: .withResponse)
  }

  func peripheral(_ p: CBPeripheral, didWriteValueFor c: CBCharacteristic, error: Error?) {
    if device === p && error != nil { close("指令发送失败") }
  }

  func peripheral(_ p: CBPeripheral, didUpdateValueFor c: CBCharacteristic, error: Error?) {
    guard device === p, c.uuid == dataID else { return }
    guard error == nil, let data = c.value else { close("读取失败"); return }
    channel.invokeMethod("packet", arguments: FlutterStandardTypedData(bytes: data))
  }
}
