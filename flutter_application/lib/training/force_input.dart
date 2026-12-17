import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'force_csv.dart';

typedef ForcePoint = (int, double); // monotonic microseconds, signed newtons

abstract interface class ForceInput implements Listenable {
  bool get selected;
  bool get ready;
  bool get scanning;
  bool get connected;
  String get name;
  String get status;
  double? get force;
  Map<String, String> get devices;
  Future<void> scan();
  Future<void> connect(String key);
  void dispose();
  Stream<ForcePoint> get readings;
  Future<void> tare();
  Future<void> close();
}

class ProgressorDecoder {
  int? _last;
  int _epoch = 0;
  List<ForcePoint> decode(Uint8List bytes) {
    if (bytes.isNotEmpty && bytes.first == 0) return [];
    if (bytes.length < 10 ||
        bytes[0] != 1 ||
        bytes[1] != bytes.length - 2 ||
        bytes[1] % 8 != 0) {
      throw const FormatException('蓝牙测力包长度或类型无效');
    }
    final data = ByteData.sublistView(bytes);
    final result = <ForcePoint>[];
    var last = _last, epoch = _epoch;
    for (int i = 2; i < bytes.length; i += 8) {
      final kg = data.getFloat32(i, Endian.little);
      final stamp = data.getUint32(i + 4, Endian.little);
      if (!kg.isFinite) throw const FormatException('拉力无效');
      if (last != null) {
        final delta = (stamp - last) & 0xffffffff;
        if (delta == 0 || delta >= 0x80000000) {
          throw const FormatException('设备时间倒退或重复');
        }
        if (stamp < last) epoch += 0x100000000;
      }
      result.add((epoch + stamp, kg * 9.80665));
      last = stamp;
    }
    _last = last;
    _epoch = epoch;
    return result;
  }
}

class DynoInput extends ChangeNotifier implements ForceInput {
  static const channel = MethodChannel('crimpquest/dyno');
  @override
  final devices = <String, String>{};
  final _stream = StreamController<ForcePoint>.broadcast(sync: true);
  @override
  Stream<ForcePoint> get readings => _stream.stream;
  ProgressorDecoder decoder = ProgressorDecoder();
  @override
  String status = '模拟模式', name = '';
  @override
  bool selected = false, connected = false, scanning = false;
  bool stable = false;
  bool _taring = false;
  final _window = <ForcePoint>[];
  @override
  double? force;
  Timer? _timeout;
  int _lastUpdate = 0;
  @override
  bool get ready => connected && stable;
  DynoInput() {
    channel.setMethodCallHandler(handle);
  }
  void _watch(int seconds) {
    _timeout?.cancel();
    _timeout = Timer(Duration(seconds: seconds), () => lost('未收到数据，请重新连接'));
  }

  Future<void> handle(MethodCall call) async {
    if (!selected) return;
    switch (call.method) {
      case 'found':
        if (!scanning) return;
        devices[call.arguments[0]] = call.arguments[1];
        notifyListeners();
      case 'lost':
        lost(call.arguments);
      case 'packet':
        if (name.isEmpty) return;
        try {
          final packet = decoder.decode(call.arguments);
          if (packet.isEmpty) return;
          _watch(2);
          for (final p in packet) {
            connected = true;
            force = p.$2;
            if (_window.isNotEmpty && p.$1 - _window.last.$1 > ForceCsv.gapUs) {
              _window.clear();
            }
            _window.add(p);
            while (p.$1 - _window.first.$1 > 1000000) {
              _window.removeAt(0);
            }
            _stream.add(p);
            // A synchronous listener can reset the connection or tare.
            // Discard the rest of the old packet in either case.
            if (_window.isEmpty) return;
          }
          final us = packet.last.$1;
          if (us - _lastUpdate >= 100000 || _lastUpdate == 0) {
            _lastUpdate = us;
            final enough = us - _window.first.$1 >= 800000;
            stable = enough && _window.every((v) => v.$2.abs() <= 2);
            if (enough) _taring = false;
            if (!_taring) status = ready ? '空载稳定' : '请卸力，等待稳定';
            notifyListeners();
          }
        } on FormatException catch (e) {
          lost(e.message);
        }
    }
  }

  void _reset() {
    _timeout?.cancel();
    connected = stable = scanning = false;
    _taring = false;
    _lastUpdate = 0;
    name = '';
    force = null;
    _window.clear();
    devices.clear();
    decoder = ProgressorDecoder();
  }

  Future<void> _command(String op, [String? key]) async {
    try {
      if (await channel.invokeMethod<bool>(op, key) != true) lost('设备不可用');
    } on PlatformException {
      lost('蓝牙操作失败');
    } on MissingPluginException {
      lost('当前平台不支持蓝牙测力');
    }
  }

  @override
  Future<void> scan() async {
    _reset();
    selected = scanning = true;
    status = '正在搜索指力计';
    notifyListeners();
    await _command('scan');
  }

  @override
  Future<void> connect(String key) async {
    final selectedName = devices[key];
    if (!scanning || selectedName == null) return;
    name = selectedName;
    scanning = false;
    status = '正在连接';
    _watch(12);
    notifyListeners();
    await _command('connect', key);
  }

  @override
  Future<void> tare() async {
    if (!connected) return;
    stable = false;
    _taring = true;
    _window.clear();
    status = '正在去皮，请保持空载';
    notifyListeners();
    await _command('tare');
  }

  void lost(String why) {
    _reset();
    status = why;
    notifyListeners();
    unawaited(_commandClose());
  }

  Future<void> _commandClose() async {
    try {
      await channel.invokeMethod<bool>('close');
    } on PlatformException {
      status = '关闭设备失败';
    } on MissingPluginException {
      return;
    }
  }

  @override
  Future<void> close() async {
    selected = false;
    _reset();
    status = '模拟模式';
    notifyListeners();
    await _commandClose();
  }

  @override
  void dispose() {
    _timeout?.cancel();
    channel.setMethodCallHandler(null);
    if (selected) unawaited(_commandClose());
    _stream.close();
    super.dispose();
  }
}
