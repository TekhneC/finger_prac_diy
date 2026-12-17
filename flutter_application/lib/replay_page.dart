part of 'training_app.dart';

class ReplayPage extends StatefulWidget {
  const ReplayPage({super.key});
  @override
  State<ReplayPage> createState() => _ReplayPageState();
}

class _ReplayPageState extends State<ReplayPage> with WidgetsBindingObserver {
  ForceCsv? data;
  Fields? report;
  String? error;
  String source = '', mode = 'free';
  final clock = Stopwatch();
  Timer? timer;
  int position = 0, anchor = 0;
  bool busy = false;
  static const modes = {
    'free': '自由测力',
    'short': '短拉',
    'F80': 'F80',
    'F60': 'F60',
    'light': '轻拉',
  };

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  void pause() {
    timer?.cancel();
    clock.stop();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed && mounted) setState(pause);
  }

  @override
  void dispose() {
    pause();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  void play() {
    final end = data!.duration;
    if (position >= end) position = 0;
    anchor = position;
    clock
      ..reset()
      ..start();
    timer = Timer.periodic(const Duration(milliseconds: 50), (_) {
      setState(() {
        position = math.min(end, anchor + clock.elapsedMicroseconds);
        if (position == end) pause();
      });
    });
  }

  Future<void> load(String label, Future<String?> Function() read) async {
    setState(() {
      pause();
      busy = true;
      error = null;
    });
    try {
      final text = await read();
      if (text == null || !mounted) return;
      final parsed = text.length < 500000
          ? ForceCsv(text)
          : await compute(_parse, (jsonEncode(IntervalProtocol.catalog), text));
      if (!mounted) return;
      data = parsed;
      source = label;
      copied = false;
      position = 0;
      mode = 'free';
      report = null;
    } on FormatException catch (e) {
      error = e.message;
    } catch (_) {
      error = '无法读取 CSV，请检查文件或剪贴板。';
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> select(String? id) async {
    if (id == null || busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      Fields? next;
      if (id != 'free') {
        final task = TrainingTask({
          ...jsonDecode(await rootBundle.loadString('assets/tasks/$id.json'))
              as Fields,
          'source': 'csv',
        });
        final csv = data!;
        next = csv.points.length < 30000
            ? task.replay(csv.readings, stopMs: (csv.duration / 1000).ceil())
            : await compute(_evaluate, (
                jsonEncode(IntervalProtocol.catalog),
                task,
                csv,
              ));
      }
      if (!mounted) return;
      report = next;
      mode = id;
      copied = false;
    } catch (_) {
      error = '任务读取或评价失败';
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  static ForceCsv _parse((String, String) input) {
    IntervalProtocol.load(input.$1);
    return ForceCsv(input.$2);
  }

  static Fields _evaluate((String, TrainingTask, ForceCsv) input) {
    final (config, task, csv) = input;
    IntervalProtocol.load(config);
    return task.replay(csv.readings, stopMs: (csv.duration / 1000).ceil());
  }

  String seconds(int us) => (us / 1e6).toStringAsFixed(3);

  @override
  Widget build(BuildContext context) {
    final csv = data;
    final value = csv?.at(position);
    return CupertinoPageScaffold(
      backgroundColor: mist,
      navigationBar: const CupertinoNavigationBar(middle: Text('拉力回放')),
      child: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(18),
          children: [
            const Text('选择拉力数据', style: heading),
            const SizedBox(height: 8),
            const Text(
              'CSV 表头为 t_us,force_kg。回放不会写入训练记录或更新 PB。',
              style: caption,
            ),
            CupertinoButton.filled(
              onPressed: busy
                  ? null
                  : () => load(
                      '30 秒示例',
                      () async => utf8.decode(
                        Uint8List.sublistView(
                          await rootBundle.load(ForceCsv.demo),
                        ),
                      ),
                    ),
              child: const Text('加载 30 秒示例'),
            ),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
              children: [
                if (Platform.isIOS)
                  CupertinoButton(
                    onPressed: busy
                        ? null
                        : () => load(
                            'CSV 文件',
                            () => _DataPageState.channel.invokeMethod<String>(
                              'importCsv',
                            ),
                          ),
                    child: const Text('选择文件'),
                  ),
                CupertinoButton(
                  onPressed: busy
                      ? null
                      : () => load(
                          '剪贴板',
                          () async =>
                              (await Clipboard.getData(Clipboard.kTextPlain))
                                  ?.text ??
                              '',
                        ),
                  child: const Text('粘贴 CSV'),
                ),
              ],
            ),
            if (busy) const CupertinoActivityIndicator(),
            if (error != null)
              Text(
                error!,
                style: const TextStyle(color: CupertinoColors.systemRed),
              ),
            if (csv != null) ...[
              Text('$source · ${csv.points.length} 个样本', style: caption),
              const SizedBox(height: 10),
              Container(
                decoration: BoxDecoration(
                  color: ink,
                  borderRadius: BorderRadius.circular(18),
                ),
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      value == null
                          ? '数据缺口'
                          : '${value.toStringAsFixed(2)} kgf',
                      style: const TextStyle(
                        color: mint,
                        fontSize: 32,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 10),
                    SizedBox(
                      height: 136,
                      child: Stack(
                        fit: StackFit.expand,
                        children: [
                          RepaintBoundary(
                            child: CustomPaint(
                              painter: _Timeline(
                                csv.points,
                                csv.peak.$2,
                                gapUs: ForceCsv.gapUs,
                              ),
                            ),
                          ),
                          Align(
                            alignment: Alignment(
                              position / csv.duration * 2 - 1,
                              0,
                            ),
                            child: Container(width: 2, color: paper),
                          ),
                        ],
                      ),
                    ),
                    Text(
                      '${seconds(position)} / ${seconds(csv.duration)} 秒',
                      style: const TextStyle(color: paper),
                    ),
                  ],
                ),
              ),
              CupertinoSlider(
                value: position.toDouble(),
                max: csv.duration.toDouble(),
                onChanged: (v) => setState(() {
                  pause();
                  position = v.round();
                }),
              ),
              CupertinoButton(
                onPressed: busy
                    ? null
                    : () => setState(clock.isRunning ? pause : play),
                child: Text(
                  clock.isRunning
                      ? '暂停'
                      : position == csv.duration
                      ? '重新播放'
                      : '播放',
                ),
              ),
              Text(
                '首次峰值 ${csv.peak.$2.toStringAsFixed(2)} kgf · ${seconds(csv.peak.$1 - csv.start)} 秒',
              ),
              Text('缺口 ${csv.gaps.length} 处', style: caption),
              for (final (a, b) in csv.gaps.take(5))
                Text(
                  '${seconds(a - csv.start)}–${seconds(b - csv.start)} 秒',
                  style: caption,
                ),
              const SizedBox(height: 20),
              const Text('整份录制的任务评价', style: heading),
              const SizedBox(height: 8),
              CupertinoSlidingSegmentedControl<String>(
                groupValue: mode,
                children: {for (final e in modes.entries) e.key: Text(e.value)},
                onValueChanged: select,
              ),
              if (report case final r?) ...[
                const SizedBox(height: 10),
                Text(
                  '标准示例 · ${r["task"]["edgeMm"]} mm · 右手 300 N / 左手 250 N',
                  style: caption,
                ),
                Text(_reportText(r)),
                CupertinoButton(
                  onPressed: () async {
                    await Clipboard.setData(ClipboardData(text: jsonEncode(r)));
                    if (mounted) setState(() => copied = true);
                  },
                  child: Text(copied ? '报告已复制' : '复制 JSON 报告'),
                ),
                for (final p in r['pulls'])
                  _ResultLine(
                    '${p["hand"]} · ${p["grip"]} · 第 ${p["set"]} 组 ${p["rep"]} 次\n${(p["durationMs"] / 1000).toStringAsFixed(1)} 秒 · 峰值 ${p["peakN"]?.toStringAsFixed(1) ?? "—"} N${_limitResult(p)}',
                  ),
              ],
            ],
          ],
        ),
      ),
    );
  }

  bool copied = false;
}

String _reportText(Fields report) =>
    '完整发力 ${report["completedPulls"]}/${report["plannedPulls"]} 次 · 时长完成 ${_ratio(report["durationRatio"])}'
    '${report.containsKey("planRatio") ? "\n计划达成 ${_ratio(report['planRatio'])} · 稳态达标 ${_ratio(report['inBandRatio'])}" : ""}'
    '${report.containsKey("planRatio") ? "\n达标 ${_seconds(report['inBandMs'])} · 偏低 ${_seconds(report['belowMs'])} · 偏高 ${_seconds(report['aboveMs'])}" : ""}'
    '\n缺测 ${(report["missingMs"] / 1000).toStringAsFixed(2)} 秒';

String _seconds(int ms) => '${(ms / 1000).toStringAsFixed(1)} 秒';
