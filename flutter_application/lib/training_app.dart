import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart' show compute;

import 'training/session_report.dart';
import 'training/force_csv.dart';

import 'dart:io';
import 'dart:math' as math;

import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter/services.dart';
import 'package:flutter/gestures.dart' show DragStartBehavior;

import 'storage.dart';
import 'review.dart';
import 'personal_best.dart';
export 'storage.dart' show TrainingLog;

import 'package:cupertino_ui/cupertino_ui.dart';

import 'training/interval_task.dart';
import 'training/interval_protocol.dart';

import 'training/demo.dart';
import 'training/force_input.dart';
import 'training/device_session.dart';
import 'training/light.dart';
import 'training/warmup.dart';
import 'training/flow.dart';
part 'warmup_page.dart';
part 'stretch_page.dart';
part 'catalog.dart';
part 'device_page.dart';
part 'visuals.dart';
part 'data_page.dart';
part 'replay_page.dart';

const ink = Color(0xff102f2c);
const mist = Color(0xfff2f5f3);
const mint = Color(0xffc2f68d);

Future<String> reviewPB(NavigatorState navigator, int id) async {
  final peaks = await TrainingLog.use((s) => s.candidates(id));
  final saved = <String>[];
  for (final p in peaks) {
    final ctx = navigator.overlay?.context;
    if (ctx == null || !ctx.mounted) break;
    final decision = await showCupertinoDialog<String>(
      context: ctx,
      builder: (dialog) => CupertinoAlertDialog(
        title: Text(
          !p.lifetime
              ? '${p.hand} · 近 7 天新高'
              : p.previous == null
              ? '${p.hand} · 建立首个 PB？'
              : '${p.hand} · 突破 PB',
        ),
        content: Text(
          '${p.grip} · ${p.edge} mm\n本次峰值 ${p.force} N'
          '${p.previousWeek == null ? "" : "\n近 7 天 PB ${p.previousWeek} N"}'
          '${p.previous == null ? "" : "\n历史 PB ${p.previous} N"}'
          '\n记录 PB 后默认用于同条件训练。只记纪录可保留原训练基准。',
        ),
        actions: [
          CupertinoDialogAction(
            onPressed: () => Navigator.pop(dialog, 'skip'),
            child: const Text('仅保存训练'),
          ),
          CupertinoDialogAction(
            onPressed: () => Navigator.pop(dialog, 'only'),
            child: const Text('只记纪录，不更新基准'),
          ),
          CupertinoDialogAction(
            isDefaultAction: true,
            onPressed: () => Navigator.pop(dialog, 'both'),
            child: const Text('记录 PB'),
          ),
        ],
      ),
    );
    if (decision == null) break;
    await TrainingLog.use(
      (s) => s.decide(
        id,
        p.hand,
        decision != 'skip',
        useForTraining: decision == 'both',
      ),
    );
    if (decision != 'skip') {
      saved.add('${p.hand} ${p.force} N${decision == "only" ? "（仅纪录）" : ""}');
    }
  }
  return saved.isEmpty ? '' : '已记录 PB · ${saved.join(" / ")}';
}

String _recentLabel(ForceMark? mark) =>
    mark == null ? '暂无' : '${mark.force} N · ${_markDate(mark.at)}';

String _markDate(DateTime value) =>
    value.toLocal().toIso8601String().split('T').first;

class TrainingApp extends StatelessWidget {
  const TrainingApp({super.key});
  @override
  Widget build(BuildContext context) => const CupertinoApp(
    title: 'CrimpQuest',
    debugShowCheckedModeBanner: false,
    theme: CupertinoThemeData(
      brightness: Brightness.light,
      primaryColor: teal,
      scaffoldBackgroundColor: mist,
      barBackgroundColor: mist,
      textTheme: CupertinoTextThemeData(
        textStyle: TextStyle(color: ink, fontSize: 16, height: 1.35),
        navTitleTextStyle: TextStyle(
          color: ink,
          fontSize: 17,
          fontWeight: FontWeight.w700,
        ),
      ),
    ),
    home: TrainingPage(),
  );
}

class TrainingPage extends StatefulWidget {
  const TrainingPage({super.key, this.project, this.conditions, this.input});
  final ForceInput? input;
  final Project? project;
  final Conditions? conditions;
  @override
  State<TrainingPage> createState() => _TrainingPageState();
}

class _TrainingPageState extends State<TrainingPage>
    with WidgetsBindingObserver {
  late final input = widget.input ?? DynoInput();
  late final bool hardware = widget.project != null && input.selected;
  String get source => hardware ? 'ble' : 'simulated';
  DeviceSession? deviceSession;
  StreamSubscription<ForcePoint>? subscription;
  String? interruption;
  int get elapsedMs => deviceSession?.ms ?? clock.elapsedMilliseconds;

  (bool, bool, bool, String)? lastStatus;
  void inputChanged() {
    if (!mounted) return;
    if (hardware && active && !input.connected) {
      interruptDevice(input.status);
    } else if (!active &&
        (input.selected, input.connected, input.ready, input.status) !=
            lastStatus) {
      lastStatus = (input.selected, input.connected, input.ready, input.status);
      setState(() {});
    }
  }

  void interruptDevice(String why) {
    if (!active || saving) return;
    interruption = why;
    paused = false;
    finishCurrent();
    unawaited(persist());
  }

  void streamDevice() {
    interruption = null;
    final stream = deviceSession = DeviceSession();
    subscription?.cancel();
    subscription = input.readings.listen((point) {
      if (!mounted || !active || saving) return;
      if (!clock.isRunning) {
        stream.pause();
        return;
      }
      if (!stream.accept(point)) {
        interruptDevice('采样中断超过 250 ms');
        return;
      }
      final s = session;
      if (s == null) {
        stream.update(demo!, point.$2);
      } else {
        s.sample(stream.ms, point.$2);
        force = point.$2;
      }
      if (!active) {
        unawaited(persist());
        return;
      }
      samples.add(stream.elapsedUs, point.$2);
    });
    int? phase;
    ticker = Timer.periodic(const Duration(milliseconds: 100), (_) {
      if (!active || !clock.isRunning) return;
      final s = session;
      if (s != null) {
        if (phase != s.phaseStart) trace.clear();
        phase = s.phaseStart;
        trace.add(force);
        if (trace.length >
            (s.activeBand == null ? 160 : (s.duration / 100).ceil())) {
          trace.removeAt(0);
        }
      }
      setState(() {});
    });
  }

  late final conditions = widget.conditions ?? Conditions();
  int get edge => conditions.edge;
  String get grip => conditions.grip;
  String hand = '右手';
  IntervalProtocol get rules =>
      f80 ? IntervalProtocol.f80 : IntervalProtocol.f60;
  Demo? demo;
  bool get live => widget.project == Project.live;
  void refresh() => setState(() {});
  void changeHand(String v) => setState(() => hand = v);
  bool get invalidLight => [hand, if (lightDual) other].any(
    (side) => forHand(side).text.trim().isNotEmpty && baselineFor(side) == null,
  );
  bool lightDual = true;
  void changeLightDual(bool value) => setState(() => lightDual = value);
  double? baselineFor(String side) {
    final n = maximum(forHand(side));
    return n.isFinite && n > 0 ? n : null;
  }

  Map<String, double> get shortBaselines => {
    for (final side in ['右手', '左手'])
      if (baselineFor(side) case final double n) side: n,
  };
  void runDemo() => setState(startDemo);
  void togglePause() => setState(() {
    paused = !paused;
    if (paused) {
      clock.stop();
    } else {
      clock.start();
    }
  });
  void startDemo() {
    ticker?.cancel();
    FocusManager.instance.primaryFocus?.unfocus();
    includeTest = true;
    mvcSummary = null;
    demo = Demo(
      widget.project!.name,
      double.tryParse(baseline.text) ?? 0,
      hand,
      shortMaxima: shortBaselines,
      plan: widget.project == Project.light
          ? LightPlan(hand, lightDual, {
              for (final side in [hand, if (lightDual) other])
                if (baselineFor(side) case final double n) side: n,
            })
          : null,
    );
    samples = Samples();
    id = DateTime.now().microsecondsSinceEpoch;
    expiry?.cancel();
    references = referenceSnapshot(id);
    paused = false;
    saveMessage = null;
    latestReport = null;
    clock
      ..reset()
      ..start();
    if (hardware) {
      streamDevice();
      return;
    }
    ticker = Timer.periodic(const Duration(milliseconds: 100), (_) {
      if (!clock.isRunning) return;
      setState(() => demo!.advance(elapsedMs, onSample: samples.add));
      if (demo!.done) unawaited(persist());
    });
  }

  final rightMax = TextEditingController(text: '300'),
      leftMax = TextEditingController(text: '300');
  double maximum(TextEditingController c) => double.tryParse(c.text) ?? 0;
  void editMax(String side) => setState(() {
    edited.add(side);
    revision++;
  });
  Samples samples = Samples();
  late int reps = rules.repetitions;
  late int sets = rules.sets;
  String? settingsMessage;
  bool loadingBest = false;
  Map<String, HandRecords> marks = {};
  final edited = <String>{};
  Timer? expiry;
  bool includeTest = true;
  String? mvcSummary;
  Future<void> changeMvcEligibility(bool value) async {
    setState(() => saving = true);
    try {
      await TrainingLog.use((s) => s.includeMvc(id, value));
      if (mounted) {
        setState(() {
          includeTest = value;
          saveMessage = mvcSummary;
        });
      }
    } catch (_) {
      if (mounted) setState(() => saveMessage = '训练基准未更新，请重试');
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  String get referenceGrip => widget.project == Project.light ? '四指半扣' : grip;
  List<String> get participating => widget.project == Project.short
      ? ['右手', '左手']
      : [hand, if (widget.project == Project.light ? lightDual : both) other];

  String markText(String side) {
    final entry = marks[side];
    final ref = entry?.training;
    if (edited.contains(side)) {
      return baselineFor(side) == null ? '未使用基准' : '本次手动设置';
    }
    if (ref == null) return baselineFor(side) == null ? '无匹配基准' : '模拟初值';
    if (entry?.eligibleWeek != null && entry?.week != ref) {
      return '近 7 天可用基准 · ${_markDate(ref.at)}';
    }
    if (entry?.fallback == true && entry?.history != ref) {
      return '历史可用基准 · ${_markDate(ref.at)}';
    }
    final label = switch (entry!.kind) {
      'weekPB' => '近 7 天 PB',
      'historyPB' => '历史 PB',
      _ => '手动基准',
    };
    return '$label · ${_markDate(ref.at)}';
  }

  String get pbLabel => [
    for (final side in ['右手', '左手'])
      if (marks[side]?.history case final record?)
        '$side · 历史 PB ${record.force} N · ${_markDate(record.at)}\n近 7 天 PB ${_recentLabel(marks[side]?.week)}',
  ].join('\n');

  Widget? get fallbackNotice {
    final sides = participating
        .where((h) => marks[h]?.fallback == true && !edited.contains(h))
        .toList();
    if (sides.isEmpty) return null;
    final label =
        sides.any((side) => marks[side]?.history != marks[side]?.training)
        ? '历史可用基准'
        : '历史 PB';
    return Padding(
      padding: const EdgeInsets.fromLTRB(18, 6, 18, 2),
      child: Text(
        '${sides.join("、")}近 7 天无可用基准，已使用$label。请核对或重新测试。',
        style: const TextStyle(
          color: Color(0xff99420f),
          fontSize: 13,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }

  Map<String, Fields> referenceSnapshot(int started) {
    final result = <String, Fields>{};
    for (final h in participating) {
      final value = baselineFor(h);
      if (value == null) continue;
      final entry = marks[h];
      final ref = entry?.training;
      if (ref != null && !edited.contains(h) && value == ref.force) {
        result[h] = ref.snapshot(entry!.kind);
      } else {
        result[h] = {
          'kind': edited.contains(h) ? 'override' : 'demo',
          'forceN': value,
          'measuredAt': DateTime.fromMicrosecondsSinceEpoch(
            started,
            isUtc: true,
          ).toIso8601String(),
        };
      }
    }
    return result;
  }

  void applyMarks(Map<String, HandRecords> next) {
    marks = next;
    expiry?.cancel();
    final now = DateTime.now();
    Duration? until;
    for (final e in next.entries) {
      final mark = e.value;
      if (!edited.contains(e.key)) {
        final value = mark.training?.force;
        forHand(e.key).text =
            value?.toString() ??
            (!hardware && (f80 || widget.project == Project.f60) ? '300' : '');
      }
      for (final peak in [mark.week, mark.eligibleWeek]) {
        if (peak == null) continue;
        final remaining = peak.at.add(const Duration(days: 7)).difference(now);
        if (until == null || remaining < until) until = remaining;
      }
    }
    if (until != null) {
      expiry = Timer(until + const Duration(milliseconds: 1), refreshMarks);
    }
  }

  Future<void> refreshMarks() async {
    if (!mounted || session != null || demo != null || marks.isEmpty) return;
    final key = referenceGrip, depth = edge;
    try {
      final next = await TrainingLog.use(
        (s) => s.recordsFor(key, depth, source: source),
      );
      if (mounted &&
          session == null &&
          demo == null &&
          key == referenceGrip &&
          depth == edge) {
        setState(() => applyMarks(next));
      }
    } catch (_) {
      if (mounted) setState(() => settingsMessage = '未能刷新训练基准');
    }
  }

  int revision = 0;
  bool alternate = true;
  bool get f80 => widget.project == Project.f80;
  bool get both => alternate && (f80 || widget.project == Project.f60);
  TextEditingController forHand(String side) =>
      side == '右手' ? rightMax : leftMax;
  String get other => hand == '右手' ? '左手' : '右手';
  double get firstMax => maximum(forHand(hand));
  bool get validMax =>
      firstMax.isFinite &&
      firstMax > 0 &&
      (!both ||
          (maximum(forHand(other)).isFinite && maximum(forHand(other)) > 0));
  Future<void> loadSettings() async {
    final current = ++revision;
    try {
      if (widget.project == null) {
        final prefs = await SharedPreferences.getInstance();
        if (mounted &&
            revision == current &&
            ModalRoute.isCurrentOf(context) == true) {
          setState(() {
            conditions.edge = prefs.getInt('edge') ?? 20;
            conditions.grip = prefs.getString('grip') ?? '四指半扣';
          });
        }
      } else if (const [
        Project.mvc,
        Project.short,
        Project.f80,
        Project.f60,
        Project.light,
      ].contains(widget.project)) {
        loadingBest = true;
        await TrainingLog.pending;
        if (!mounted || current != revision) return;
        final project = widget.project!;
        final key = project == Project.light ? '四指半扣' : grip;
        final (records, plan) = await TrainingLog.use(
          (s) =>
              (s.recordsFor(key, edge, source: source), s.plan(project.name)),
        );
        if (mounted && current == revision && session == null && demo == null) {
          setState(() {
            applyMarks(records);
            if (project == Project.f80 || project == Project.f60) {
              if (plan?['firstHand'] == '左手' || plan?['firstHand'] == '右手') {
                hand = plan!['firstHand'];
                alternate = plan['alternate'] != false;
              }
              reps = plan?['reps'] ?? reps;
              sets = plan?['sets'] ?? sets;
            }
          });
        }
      }
    } catch (_) {
      if (mounted && widget.project != null) {
        setState(() => settingsMessage = '未能读取个人设置');
      }
    } finally {
      if (mounted && loadingBest && current == revision) {
        setState(() => loadingBest = false);
      }
    }
  }

  Future<void> rememberConditions() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setInt('edge', edge);
      await prefs.setString('grip', grip);
    } catch (_) {
      debugPrint('Unable to persist grip settings');
    }
  }

  Future<void> rememberPlan(double maxN) async {
    final second = both ? maximum(forHand(other)) : null;
    final secondSide = other;
    final snapshot = (hand, grip, edge, widget.project!.name, reps, sets);
    try {
      await TrainingLog.use((s) {
        if (!hardware) s.remember(snapshot.$1, snapshot.$2, snapshot.$3, maxN);
        if (!hardware && second != null) {
          s.remember(secondSide, snapshot.$2, snapshot.$3, second);
        }
        s.setPlan(snapshot.$4, {
          'reps': snapshot.$5,
          'sets': snapshot.$6,
          'firstHand': snapshot.$1,
          'alternate': second != null,
        });
      });
      if (mounted) {
        setState(() => settingsMessage = hardware ? '已保存组次预设' : '已保存手动基准和当前预设');
      }
    } catch (_) {
      if (mounted) setState(() => settingsMessage = '设置保存失败');
    }
  }

  final baseline = TextEditingController(text: '300');
  final clock = WidgetsBinding.instance.samplingClock.stopwatch();
  Timer? ticker;
  IntervalSession? session;
  bool paused = false, saving = false;
  String? saveMessage;
  Fields? latestReport;
  Map<String, Fields> references = {};
  int id = 0;
  double force = 0;
  final trace = <double>[];
  bool get active =>
      (demo != null && !demo!.done) ||
      session != null && session!.phase != TrainingPhase.finished;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    input.addListener(inputChanged);
    if (hardware ||
        widget.project == Project.light ||
        widget.project == Project.short) {
      rightMax.clear();
      leftMax.clear();
    }
    unawaited(loadSettings());
    if (live) startDemo();
    if (widget.project == Project.short) hand = '右手 / 左手';
    if (widget.project == Project.hold) baseline.text = '180';
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(refreshMarks());
    if (live && state == AppLifecycleState.resumed && paused) togglePause();
    if (state != AppLifecycleState.resumed && active && !paused) {
      clock.stop();
      setState(() => paused = true);
    }
  }

  @override
  void dispose() {
    expiry?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    subscription?.cancel();
    input.removeListener(inputChanged);
    if (widget.input == null) input.dispose();
    ticker?.cancel();
    rightMax.dispose();
    leftMax.dispose();
    baseline.dispose();
    super.dispose();
  }

  Future<T?> choose<T>(String title, List<T> choices) =>
      showCupertinoModalPopup<T>(
        context: context,
        builder: (sheet) => CupertinoActionSheet(
          title: Text(title),
          actions: [
            for (final item in choices)
              CupertinoActionSheetAction(
                onPressed: () => Navigator.pop(sheet, item),
                child: Text('$item'),
              ),
          ],
          cancelButton: CupertinoActionSheetAction(
            onPressed: () => Navigator.pop(sheet),
            child: const Text('取消'),
          ),
        ),
      );

  Future<void> selectCondition(bool depth) async {
    final wasRunning = active && !paused;
    if (wasRunning) clock.stop();
    try {
      final value = depth
          ? await choose<int>('边缘深度（mm）', [10, 15, 20, 25, 30])
          : await choose<String>('握法', ['四指半扣', '四指开放握', '三指开放握']);
      if (!mounted || value == null || value == (depth ? edge : grip)) return;
      if (active && !live) {
        final confirmed = await showCupertinoDialog<bool>(
          context: context,
          builder: (ctx) => CupertinoAlertDialog(
            title: const Text('结束本次并更换？'),
            content: const Text('保留已完成的演示记录，新条件将另开一次训练。'),
            actions: [
              CupertinoDialogAction(
                onPressed: () => Navigator.pop(ctx, false),
                child: const Text('继续本次'),
              ),
              CupertinoDialogAction(
                onPressed: () => Navigator.pop(ctx, true),
                child: const Text('结束并更换'),
              ),
            ],
          ),
        );
        if (confirmed != true || !mounted || !active) return;
        finishCurrent();
        if (!await persist()) return;
      }
      if (!mounted) return;
      setState(() {
        if (depth) {
          conditions.edge = value as int;
        } else {
          conditions.grip = value as String;
        }
        marks = {};
        edited.clear();
        expiry?.cancel();
        session = null;
        demo = null;
        rightMax.clear();
        leftMax.clear();
        if (live) startDemo();
        if (widget.project != Project.hold) baseline.clear();
        settingsMessage = null;
      });
      unawaited(rememberConditions());
      if (widget.project != null) {
        unawaited(loadSettings());
      } else {
        revision++;
      }
    } finally {
      if (mounted && wasRunning && active && !paused) clock.start();
    }
  }

  bool confirmingExit = false;

  Future<void> confirmExit() async {
    if (confirmingExit || saving || !active || live) return;
    confirmingExit = true;
    final wasRunning = clock.isRunning;
    clock.stop();
    try {
      final exit = await showCupertinoDialog<bool>(
        context: context,
        builder: (ctx) => CupertinoAlertDialog(
          title: const Text('结束本次并返回？'),
          content: const Text('结束后会保存本次记录。'),
          actions: [
            CupertinoDialogAction(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('留在本页'),
            ),
            CupertinoDialogAction(
              isDestructiveAction: true,
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('保存并返回'),
            ),
          ],
        ),
      );
      if (!mounted || exit != true || !active) return;
      finishCurrent();
      if (await persist() &&
          mounted &&
          ModalRoute.isCurrentOf(context) == true) {
        Navigator.pop(context);
      }
    } finally {
      confirmingExit = false;
      if (mounted && active && wasRunning && !paused) clock.start();
    }
  }

  void finishCurrent() {
    session?.finish(atMs: elapsedMs);
    if (demo != null) {
      demo!.light?.finish();
      demo!
        ..done = true
        ..result = live
            ? '实时测力 · ${(demo!.n / 10).toStringAsFixed(1)} 秒 · 末次 ${demo!.force.round()} N'
            : '提前结束 · 已完成 ${demo!.pulls.length} 次';
    }
  }

  WarmupPlan get warmupPlan {
    final short = widget.project == Project.short;
    return WarmupPlan({
      for (final side in participating)
        side: short
            ? marks[side]?.eligibleWeek?.force
            : rules.band(baselineFor(side)!).target,
    }, short: short);
  }

  Future<void> openWarmup() async {
    FocusManager.instance.primaryFocus?.unfocus();
    final plan = warmupPlan;
    final start = await Navigator.of(context).push<bool>(
      CupertinoPageRoute<bool>(
        builder: (_) =>
            _WarmupPage(plan, hardware ? input : null, '$edge mm · $grip'),
      ),
    );
    if (!mounted || start != true || (hardware && !input.ready)) return;
    if (plan.short) {
      runDemo();
    } else if (validMax) {
      begin();
    }
  }

  void begin() {
    if (!validMax) return;
    final maxN = firstMax;
    session = IntervalSession(
      IntervalTask(
        hand: hand,
        grip: grip,
        edgeMm: edge,
        maximumN: maxN,
        otherMaximumN: both ? maximum(forHand(other)) : null,
        intensity: f80 ? .8 : .6,
        repetitions: reps,
        sets: sets,
      ),
      gapMs: hardware ? ForceCsv.gapUs ~/ 1000 : null,
    );
    FocusManager.instance.primaryFocus?.unfocus();
    samples = Samples();
    id = DateTime.now().microsecondsSinceEpoch;
    expiry?.cancel();
    references = referenceSnapshot(id);
    force = 0;
    trace.clear();
    paused = false;
    saveMessage = null;
    latestReport = null;
    clock
      ..reset()
      ..start();
    ticker?.cancel();
    if (hardware) {
      streamDevice();
    } else {
      ticker = Timer.periodic(const Duration(milliseconds: 100), (_) => tick());
    }
    setState(() {});
  }

  void tick() {
    final s = session;
    if (s == null || !active || !clock.isRunning) return;
    final t = elapsedMs;
    final previous = s.phaseStart;
    s.advance(t);
    if (s.phaseStart != previous) trace.clear();
    if (!active) {
      unawaited(persist());
      return;
    }
    final ramp = ((t - s.phaseStart) / 900).clamp(0.0, 1.0);
    force = s.phase == TrainingPhase.pull
        ? s.targetN * ramp * (1 + .035 * math.sin(t / 460) - .018 * (s.rep - 1))
        : 0;
    samples.add(t * 1000, force);
    s.sample(t, force);
    trace.add(force);
    if (trace.length >
        (s.activeBand == null ? 160 : (s.duration / 100).ceil())) {
      trace.removeAt(0);
    }
    setState(() {});
  }

  Iterable<Reading> reportReadings(Uint8List bytes) sync* {
    int last = -1;
    for (final (us, n) in Samples.decode(bytes)) {
      final ms = us ~/ 1000;
      if (ms != last) yield (ms, n);
      last = ms;
    }
  }

  Fields? buildReport(Uint8List bytes) {
    final s = session;
    final light = demo?.light;
    final short = demo?.short;
    if (s == null && short == null && light == null) return null;
    final description = TrainingTask({
      'schema': IntervalProtocol.catalog['schema'],
      'source': source,
      'version': IntervalProtocol.f80.version,
      'id': s?.task.rules.id ?? (light != null ? 'light' : 'short'),
      'first': s?.task.hand ?? light?.first ?? '右手',
      'dual': s?.task.alternating ?? light?.dual ?? true,
      'grip': light != null ? '四指半扣' : grip,
      'edgeMm': edge,
      if (s != null) ...{
        'mvcN': {
          s.task.hand: s.task.maximumN,
          if (s.task.alternating) s.task.otherHand: s.task.otherMaximumN,
        },
        'sets': s.task.sets,
        'repetitions': s.task.repetitions,
      } else
        'mvcN': light?.maxima ?? short!.maxima,
    });
    final events = <Fields>[
      if (s != null) ...[
        for (final row in s.pulls)
          if (row['reason'] == '提前结束本组')
            {
              'type': 'endSet',
              'atMs': (row['startMs'] as int) + (row['durationMs'] as int),
            },
        for (final at in s.skippedRests) {'type': 'skipRest', 'atMs': at},
      ],
    ]..sort((a, b) => (a['atMs'] as int).compareTo(b['atMs']));
    return description.replay(
      reportReadings(bytes),
      actions: events,
      stopMs:
          s?.now ??
          (demo!.done && demo!.result.startsWith('提前结束')
              ? deviceSession?.ms
              : null) ??
          demo!.n * 100,
    );
  }

  Future<bool> persist() async {
    ticker?.cancel();
    subscription?.cancel();
    clock.stop();
    final s = session;
    setState(() => saving = true);
    try {
      final navigator = Navigator.of(context);
      final project = widget.project!;
      final mvc = project == Project.mvc && demo!.n == 60;
      final sessionId = id;
      final bytes = samples.bytes();
      final report = latestReport = buildReport(bytes);
      await TrainingLog.save({
        'report': ?report,
        if (report != null) 'trainingReferences': references,
        if (project == Project.mvc) 'mvcComplete': mvc,
        if (mvc) 'peakN': demo!.trace.reduce(math.max),
        'startedAt': DateTime.fromMicrosecondsSinceEpoch(id).toIso8601String(),
        'startedAtUtc': DateTime.fromMicrosecondsSinceEpoch(
          id,
          isUtc: true,
        ).toIso8601String(),
        'source': source,
        if (interruption != null) 'interruption': interruption,
        'task':
            s?.task.toJson(gapMs: s.gapMs) ??
            {
              'protocol': widget.project!.name,
              if (demo?.short != null) ...demo!.short!.parameters,
              'hand': hand,
              'edgeMm': edge,
              'grip': grip,
              if (demo?.light != null) ...demo!.light!.snapshot,
              if (widget.project == Project.hold) 'targetN': demo!.target,
            },
        'project': widget.project!.label,
        if (demo?.short case final p?)
          'attempts': [
            ...p.attempts,
            if (p.pulling && p.elapsed > 0) {...p.current, 'interrupted': true},
          ],
        if (s != null && s.skippedRests.isNotEmpty)
          'skippedSharedRestAtMs': s.skippedRests,
        'pulls': s?.pulls ?? demo!.light?.records ?? demo!.pulls,
        'reason': interruption ?? s?.endReason ?? demo!.result,
        'elapsedMs':
            deviceSession?.ms ?? (demo != null ? demo!.n * 100 : s!.now),
        '_bytes': bytes,
        'schema': 1,
        if (!hardware && demo != null) 'samplePeriodMs': 100,
      }, id);
      var message = hardware
          ? '${interruption == null ? "" : "$interruption · "}实测记录已保存到本机'
          : '演示记录已保存到本机';
      // A voluntary stop also produces a training report. Tests have none.
      final seconds = stretchSeconds(interrupted: interruption != null);
      if (mounted &&
          report != null &&
          seconds > 0 &&
          ModalRoute.isCurrentOf(context) == true) {
        setState(() => saveMessage = message);
        try {
          await navigator.push<void>(
            CupertinoPageRoute<void>(
              builder: (_) => _StretchPage(seconds),
              fullscreenDialog: true,
            ),
          );
        } catch (_) {
          message += ' · 拉伸计时未能启动';
        }
        if (!mounted) return true;
      }
      try {
        if (mvc && demo!.trace.reduce(math.max) > 0) {
          final record = await TrainingLog.use(
            (s) => s.recordsFor(grip, edge, source: source)[hand]!,
          );
          message +=
              '\n$hand · 历史 PB ${record.history?.force} N · 近 7 天 PB ${record.week?.force} N';
          mvcSummary = message;
        } else if (interruption == null &&
            [Project.short, Project.f80, Project.f60].contains(project)) {
          final result = await reviewPB(navigator, sessionId);
          if (result.isNotEmpty) message += '\n$result';
        }
      } catch (_) {
        message += ' · PB 同步失败';
      }
      if (mounted) setState(() => saveMessage = message);
      return true;
    } catch (_) {
      if (mounted) setState(() => saveMessage = '保存失败，可重试');
      return false;
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Widget title(String text) => Text(
    text,
    style: const TextStyle(
      color: ink,
      fontSize: 30,
      fontWeight: FontWeight.w700,
    ),
  );
  Widget panel(List<Widget> children, {bool dark = false}) => Container(
    margin: const EdgeInsets.only(bottom: 14),
    padding: const EdgeInsets.all(20),
    decoration: dark
        ? const BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [Color(0xff164d44), Color(0xff082723)],
            ),
            borderRadius: BorderRadius.all(Radius.circular(24)),
          )
        : surface,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: children,
    ),
  );
  Widget action(String label, VoidCallback? fn) => CupertinoButton(
    key: ValueKey('action-$label'),
    color: teal,
    borderRadius: BorderRadius.circular(16),
    padding: const EdgeInsets.symmetric(vertical: 15, horizontal: 12),
    onPressed: fn,
    child: Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (label.startsWith('开始')) ...[
          const Icon(CupertinoIcons.play_fill, size: 17, color: mint),
          const SizedBox(width: 8),
        ],
        Flexible(
          child: Text(
            label,
            style: const TextStyle(
              color: paper,
              fontSize: 17,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
      ],
    ),
  );
  Widget link(String label, VoidCallback? fn) => CupertinoButton(
    padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8),
    onPressed: fn,
    child: Text(
      label,
      style: TextStyle(
        fontSize: 15,
        fontWeight: FontWeight.w600,
        color: label.startsWith('结束') ? const Color(0xffab4429) : teal,
      ),
    ),
  );
  Widget option(String name, String value, VoidCallback fn) {
    final home = widget.project == null;
    return Expanded(
      child: CupertinoButton(
        color: home ? const Color(0x24ffffff) : paper,
        borderRadius: BorderRadius.circular(14),
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 8),
        onPressed: saving ? null : fn,
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    name,
                    style: TextStyle(
                      fontSize: 12,
                      color: home ? const Color(0xffc2dcd2) : muted,
                    ),
                  ),
                  Text(
                    value,
                    style: TextStyle(
                      fontSize: 16,
                      color: home ? paper : ink,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
            Icon(
              CupertinoIcons.chevron_down,
              size: 14,
              color: home ? mint : teal,
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = session;
    final maxN = firstMax;
    final taskName = f80 ? '力量耐力间歇' : '持续耐力间歇';
    final project = widget.project;
    final controls = Row(
      children: [
        option('边缘深度', '$edge mm', () => selectCondition(true)),
        if (project != Project.light) ...[
          const SizedBox(width: 10),
          option('握法', grip, () => selectCondition(false)),
        ],
      ],
    );
    return PopScope(
      canPop: !saving && (!active || live),
      onPopInvokedWithResult: (popped, _) {
        if (!popped) unawaited(confirmExit());
      },
      child: CupertinoPageScaffold(
        backgroundColor: mist,
        navigationBar: project == null
            ? null
            : CupertinoNavigationBar(
                border: null,
                middle: Text(project.label),
                trailing: _Badge(
                  hardware ? (input.connected ? '蓝牙实测' : '已断连') : '模拟拉力',
                ),
              ),
        child: SafeArea(
          top: project != null,
          child: Column(
            children: [
              if (project == null)
                _Masthead(
                  controls,
                  input.selected ? (input.connected ? '已连接' : '未连接') : '模拟',
                  () =>
                      Navigator.of(context)
                          .push(SessionRoute(DevicePage(input))),
                )
              else
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
                  child: controls,
                ),
              Expanded(
                child: loadingBest
                    ? const Center(child: CupertinoActivityIndicator())
                    : project == null
                    ? Catalog((item) async {
                        if (input.selected && !input.ready) {
                          await Navigator.of(context)
                              .push(SessionRoute(DevicePage(input)));
                          return;
                        }
                        await Navigator.of(context).push(
                          SessionRoute(
                            TrainingPage(
                              project: item,
                              conditions: conditions,
                              input: input,
                            ),
                          ),
                        );
                        if (mounted) setState(() {});
                      })
                    : project != Project.f80 && project != Project.f60
                    ? demoBody(project)
                    : ListView(
                        key: ValueKey(
                          s == null
                              ? 'setup'
                              : active
                              ? 'run'
                              : 'result',
                        ),
                        padding: const EdgeInsets.all(16),
                        children: [
                          if (s == null) ...[
                            panel([
                              _Summary(
                                project,
                                '拉 ${rules.pullMs ~/ 1000} 秒 · 休 ${rules.restMs ~/ 1000} 秒',
                              ),
                              Text(
                                '实验协议 v${rules.version} · 目标带 ${rules.lowerPct}–${rules.upperPct}% MVC\n每次前 ${rules.rampMs / 1000} 秒起力，不计稳态达标率',
                                style: caption,
                              ),

                              ...[
                                const SizedBox(height: 10),
                                CupertinoSlidingSegmentedControl<bool>(
                                  groupValue: alternate,
                                  children: const {
                                    true: Text('按组交替'),
                                    false: Text('单手'),
                                  },
                                  onValueChanged: (v) {
                                    if (v != null) {
                                      setState(() {
                                        alternate = v;
                                        revision++;
                                      });
                                    }
                                  },
                                ),
                                if (both)
                                  Padding(
                                    padding: const EdgeInsets.only(top: 8),
                                    child: Text(
                                      f80 ? '同手休满 8 分钟 · 换手至少 15 秒' : '同手休满 6 分钟 · 轮内换手 15 秒\n双手休息至少 60 秒，仅补足部分可跳过',
                                      style: caption,
                                    ),
                                  ),
                              ],
                              const SizedBox(height: 14),
                              CupertinoSlidingSegmentedControl<String>(
                                groupValue: hand,
                                children: {
                                  '左手': Text(both ? '左手先练' : '左手'),
                                  '右手': Text(both ? '右手先练' : '右手'),
                                },
                                onValueChanged: (v) {
                                  if (v != null && v != hand) {
                                    setState(() {
                                      hand = v;
                                      revision++;
                                      settingsMessage = null;
                                    });
                                  }
                                },
                              ),
                              const SizedBox(height: 16),
                              ...[
                                const Text(
                                  '训练 MVC（N）',
                                  style: TextStyle(fontWeight: FontWeight.w600),
                                ),
                                const SizedBox(height: 6),
                                Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    for (final side in [hand, if (both) other])
                                      Expanded(
                                        child: Padding(
                                          padding: const EdgeInsets.all(4),
                                          child: Column(
                                            children: [
                                              Text(side, style: caption),
                                              Text(
                                                markText(side),
                                                style: caption,
                                                textAlign: TextAlign.center,
                                              ),
                                              const SizedBox(height: 5),
                                              CupertinoTextField(
                                                textAlign: TextAlign.center,
                                                style: const TextStyle(
                                                  color: ink,
                                                  fontSize: 21,
                                                  fontWeight: FontWeight.w600,
                                                ),
                                                decoration: fieldBox,
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                      horizontal: 10,
                                                      vertical: 11,
                                                    ),
                                                key: ValueKey(side),
                                                controller: forHand(side),
                                                placeholder: '输入基准',
                                                keyboardType:
                                                    const TextInputType.numberWithOptions(
                                                      decimal: true,
                                                    ),
                                                onChanged: (_) => editMax(side),
                                              ),
                                              const SizedBox(height: 6),
                                              if (maximum(forHand(side))
                                                      .isFinite &&
                                                  maximum(forHand(side)) >
                                                      0) ...[
                                                Text(
                                                  '目标 ${rules.band(maximum(forHand(side))).target.round()} N',
                                                ),
                                                Text(
                                                  rules
                                                      .band(
                                                        maximum(forHand(side)),
                                                      )
                                                      .range,
                                                  style: caption,
                                                ),
                                                if (rules.floorPct != null)
                                                  Text(
                                                    '掉力提醒线 ${rules.band(maximum(forHand(side))).floor!.round()} N',
                                                    style: const TextStyle(
                                                      fontSize: 13,
                                                    ),
                                                  ),
                                              ],
                                            ],
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                                Text(
                                  hardware
                                      ? '请填写实测最大力或先完成同条件测试。'
                                      : '无基准时初始 300 N 为模拟值，请分别核对。',
                                  style: caption,
                                ),
                              ],
                            ]),
                            DecoratedBox(
                              decoration: surface,
                              child: Wrap(
                                alignment: WrapAlignment.spaceAround,
                                children: [
                                  link('$sets 组 ⌄', () async {
                                    final v = await choose(
                                      '组数',
                                      List.generate(6, (i) => i + 1),
                                    );
                                    if (mounted && v != null) {
                                      setState(() {
                                        sets = v;
                                        revision++;
                                      });
                                    }
                                  }),
                                  link('每组 $reps 次 ⌄', () async {
                                    final v = await choose('每组次数', [
                                      1,
                                      3,
                                      6,
                                      8,
                                      10,
                                      12,
                                      16,
                                      20,
                                      24,
                                    ]);
                                    if (mounted && v != null) {
                                      setState(() {
                                        reps = v;
                                        revision++;
                                      });
                                    }
                                  }),
                                ],
                              ),
                            ),
                            if (settingsMessage != null) Text(settingsMessage!),
                            link(
                              hardware ? '保存组次预设' : '保存手动基准和预设',
                              validMax ? () => rememberPlan(maxN) : null,
                            ),
                          ] else if (active) ...[
                            title(
                              paused
                                  ? '已暂停'
                                  : switch (s.phase) {
                                      TrainingPhase.pull => '发力',
                                      TrainingPhase.sharedRest => '双手休息',
                                      TrainingPhase.betweenSets =>
                                        s.switching ? '换至${s.hand}' : '组间休息',
                                      _ => '放松',
                                    },
                            ),
                            const SizedBox(height: 12),
                            panel([
                              Text(
                                '${s.hand} · 第 ${s.set}/${s.task.sets} 组 · 第 ${s.rep}/${s.task.repetitions} 次',
                                style: const TextStyle(color: mint),
                              ),
                              const SizedBox(height: 12),
                              _LiveMetrics(s, force),
                              const SizedBox(height: 12),
                              SizedBox(
                                height: MediaQuery.sizeOf(context).height < 700
                                    ? 72
                                    : 110,
                                child: CustomPaint(
                                  painter: ForceChart(
                                    List.of(trace),
                                    s.activeBand?.target ?? 0,
                                    band: s.activeBand,
                                    slots: s.activeBand == null
                                        ? 160
                                        : (s.duration / 100).ceil(),
                                  ),
                                ),
                              ),
                            ], dark: true),
                            if (s.phase == TrainingPhase.sharedRest)
                              Text(
                                s.canSkipSharedRest
                                    ? '请换至${s.hand} · 可跳过补足的 ${(s.skippableMs / 1000).ceil()} 秒'
                                    : '请换至${s.hand}，休息结束直接发力',
                              ),
                            if (s.canSkipSharedRest)
                              action(
                                '跳过双手休息',
                                paused
                                    ? null
                                    : () => setState(() {
                                        s.advance(elapsedMs);
                                        s.skipSharedRest();
                                        trace.clear();
                                      }),
                              ),
                            if (s.lowForce ||
                                (both && s.phase == TrainingPhase.pull))
                              link(s.lowForce ? '持续低于阈值 · 结束本组' : '提前结束本组', () {
                                s.endSet(atMs: elapsedMs);
                                trace.clear();
                                force = 0;
                                if (!active) {
                                  unawaited(persist());
                                } else {
                                  setState(() {});
                                }
                              }),
                            Row(
                              children: [
                                Expanded(
                                  child: action(
                                    paused ? '继续' : '暂停',
                                    togglePause,
                                  ),
                                ),
                                const SizedBox(width: 14),
                                Expanded(
                                  child: DecoratedBox(
                                    decoration: surface,
                                    child: link('结束并保存', () {
                                      finishCurrent();
                                      unawaited(persist());
                                    }),
                                  ),
                                ),
                              ],
                            ),
                          ] else ...[
                            title('训练结果'),
                            const SizedBox(height: 14),
                            panel([
                              Text(
                                '$taskName · ${s.task.label} · ${s.task.edgeMm} mm · ${s.task.grip}',
                              ),
                              const SizedBox(height: 12),
                              Text(s.endReason ?? '训练结束'),
                              const SizedBox(height: 8),
                              if (latestReport case final Fields report)
                                Text(_reportText(report))
                              else
                                Text(
                                  _evaluationSummary(
                                    s.pulls,
                                    s.task.rules.version,
                                  ),
                                ),
                              Text(saveMessage ?? '正在保存…', style: caption),
                            ]),
                            for (final p in s.pulls)
                              _ResultLine(
                                '${p["hand"]} · 第 ${p["set"]} 组 · 第 ${p["rep"]} 次    平均 ${(p["meanN"] as double?)?.round() ?? "—"} N · 稳态达标 ${_ratio(p["inBandRatio"])}',
                              ),
                            if (saveMessage == '保存失败，可重试')
                              action('重新保存', saving ? null : () => persist()),
                            link(
                              '返回训练列表',
                              saving ? null : () => Navigator.pop(context),
                            ),
                          ],
                        ],
                      ),
              ),
              if (!loadingBest &&
                  demo == null &&
                  s == null &&
                  [
                    Project.light,
                    Project.short,
                    Project.f80,
                    Project.f60,
                  ].contains(project))
                ?fallbackNotice,
              if (!loadingBest &&
                  s == null &&
                  demo == null &&
                  (project == Project.short ||
                      ((project == Project.f80 || project == Project.f60) &&
                          validMax)))
                link(
                  '专项热身 · ${warmupPlan.durationLabel}',
                  hardware && !input.ready ? null : openWarmup,
                ),
              if (project != null &&
                  project != Project.live &&
                  !loadingBest &&
                  s == null &&
                  demo == null)
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 6, 16, 10),
                  child: action(
                    hardware
                        ? (!input.ready
                              ? input.status
                              : project.index < 5
                              ? '开始实测评估'
                              : '开始实测训练')
                        : project.index < 5
                        ? '开始模拟评估'
                        : '开始模拟训练',
                    hardware && !input.ready
                        ? null
                        : switch (project) {
                            Project.f80 ||
                            Project.f60 => validMax ? begin : null,
                            Project.light when invalidLight => null,
                            Project.hold
                                when !maximum(baseline).isFinite ||
                                    maximum(baseline) <= 0 =>
                              null,
                            _ => runDemo,
                          },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class TrainingHistory extends StatefulWidget {
  const TrainingHistory({super.key});
  @override
  State<TrainingHistory> createState() => _TrainingHistoryState();
}

class _TrainingHistoryState extends State<TrainingHistory> {
  final filters = <String, String>{};
  Widget filter(String name, Set<String> values) => CupertinoButton(
    padding: const EdgeInsets.symmetric(horizontal: 7),
    onPressed: () async {
      final selected = await showCupertinoModalPopup<String>(
        context: context,
        builder: (ctx) => CupertinoActionSheet(
          title: Text(name),
          actions: [
            for (final value in ['', ...values])
              CupertinoActionSheetAction(
                onPressed: () => Navigator.pop(ctx, value),
                child: Text(value.isEmpty ? '全部' : value),
              ),
          ],
          cancelButton: CupertinoActionSheetAction(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('取消'),
          ),
        ),
      );
      if (mounted && selected != null) {
        setState(() {
          if (selected.isEmpty) {
            filters.remove(name);
          } else {
            filters[name] = selected;
          }
        });
      }
    },
    child: Text(filters[name] ?? name, style: const TextStyle(fontSize: 14)),
  );
  late Future<List<Map<String, dynamic>>> records = load();
  Future<List<Map<String, dynamic>>> load() async {
    await TrainingLog.pending;
    return TrainingLog.readAll();
  }

  Future<void> retry() async {
    for (final e in TrainingLog.failed.entries.toList()) {
      try {
        final navigator = Navigator.of(context);
        await TrainingLog.save(e.value, e.key);
        if (navigator.mounted) await reviewPB(navigator, e.key);
      } catch (_) {
        continue;
      }
    }
    if (mounted) setState(() => records = load());
  }

  @override
  Widget build(BuildContext context) => CupertinoPageScaffold(
    backgroundColor: mist,
    navigationBar: CupertinoNavigationBar(
      middle: const Text('训练记录'),
      trailing: CupertinoButton(
        padding: EdgeInsets.zero,
        onPressed: () async {
          await Navigator.of(context).push(SessionRoute(const DataPage()));
          if (mounted) setState(() => records = load());
        },
        child: const Text('数据'),
      ),
    ),
    child: SafeArea(
      child: FutureBuilder<List<Map<String, dynamic>>>(
        future: records,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return const Center(child: CupertinoActivityIndicator());
          }
          final all = snapshot.data ?? [];
          final rows = all
              .where((row) => matchesHistory(row, filters))
              .toList();
          final trends = mvcTrends(rows);
          final options = all.map(dimensions).toList();
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              if (TrainingLog.failed.isNotEmpty)
                CupertinoButton.filled(
                  onPressed: retry,
                  child: Text('${TrainingLog.failed.length} 条未写入 · 点击重试（退出前）'),
                ),
              if (snapshot.hasError)
                CupertinoButton(
                  onPressed: retry,
                  child: const Text('读取记录失败 · 重试'),
                )
              else if (all.isNotEmpty) ...[
                Wrap(
                  children: [
                    for (final k in options.first.keys)
                      filter(
                        k,
                        k == '手别'
                            ? {'左手', '右手'}
                            : {for (final v in options) v[k]!},
                      ),
                  ],
                ),
                if (rows.isEmpty) const Text('没有符合筛选条件的记录'),
                if (trends.isNotEmpty)
                  Container(
                    decoration: surface,
                    padding: const EdgeInsets.all(14),
                    margin: const EdgeInsets.only(bottom: 12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('MVC 峰值趋势 · 最近 5 次', style: heading),
                        for (final line in trends)
                          Padding(
                            padding: const EdgeInsets.only(top: 8),
                            child: Text(line, style: caption),
                          ),
                      ],
                    ),
                  ),
              ] else if (rows.isEmpty)
                const Padding(
                  padding: EdgeInsets.only(top: 96),
                  child: Column(
                    children: [
                      Icon(CupertinoIcons.clock, size: 48, color: teal),
                      SizedBox(height: 18),
                      Text('还没有已保存的记录', style: heading),
                      SizedBox(height: 8),
                      Text('完成评估或训练后，在这里查看拉力曲线。', style: caption),
                    ],
                  ),
                ),
              for (final row in rows)
                Container(
                  key: ValueKey(row['id']),
                  padding: const EdgeInsets.all(16),
                  margin: const EdgeInsets.only(bottom: 12),
                  decoration: surface,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              '${row["project"] ?? row["task"]["protocol"]}',
                              style: heading,
                            ),
                          ),
                          _Badge(sourceLabel(row['source'])),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        '${row["startedAt"].toString().substring(0, 16).replaceFirst("T", " ")} · ${row["task"]["hand"]} · ${row["task"]["edgeMm"]} mm · ${row["task"]["grip"]}',
                        style: const TextStyle(
                          fontSize: 13,
                          color: CupertinoColors.systemGrey,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text('${row["reason"] ?? "—"}'),
                      if (row['trainingReferences'] case final Map refs)
                        for (final e in refs.entries)
                          Text(
                            '${e.key} · ${_referenceDescription(e.value)}',
                            style: caption,
                          ),
                      if (row['recordOnly'] is List)
                        Text(
                          '${row["recordOnly"].join("、")}仅记纪录，不用于训练基准',
                          style: caption,
                        ),
                      if (row['acceptedPB'] is List)
                        Text('已记录 PB · ${row["acceptedPB"].join(" / ")}'),
                      if (row['samples'] > 0)
                        CupertinoButton(
                          padding: EdgeInsets.zero,
                          onPressed: () =>
                              Navigator.of(context)
                                  .push(SessionRoute(CurvePage(row))),
                          child: Text(
                            '${row["legacy"] == true ? "旧版片段" : "查看曲线"} · ${row["samples"]} 点',
                          ),
                        ),
                      if (row['report'] case final Fields report) ...[
                        Text(_reportText(report)),
                        CupertinoButton(
                          padding: EdgeInsets.zero,
                          onPressed: () async {
                            await Clipboard.setData(
                              ClipboardData(text: jsonEncode(report)),
                            );
                            if (context.mounted) {
                              await showCupertinoDialog<void>(
                                context: context,
                                builder: (ctx) => CupertinoAlertDialog(
                                  title: const Text('已复制训练报告'),
                                  actions: [
                                    CupertinoDialogAction(
                                      onPressed: () => Navigator.pop(ctx),
                                      child: const Text('好'),
                                    ),
                                  ],
                                ),
                              );
                            }
                          },
                          child: const Text('复制 JSON 报告'),
                        ),
                      ] else if (row["task"]["evaluation"] case {
                        "version": final String version,
                      })
                        Text(_evaluationSummary(row['pulls'], version)),
                      if (row["task"]["targetsN"] is Map)
                        for (final side in ['右手', '左手'])
                          Text(
                            '$side · 目标 ${row["task"]["targetsN"][side].round()} N · 完成 ${(row["pulls"] as List).where((p) => p["hand"] == side && p["reason"] == "完成").length} 次',
                          )
                      else if (row["task"]["targetN"] is num)
                        Text('目标 ${row["task"]["targetN"].round()} N'),
                      if (row['attempts'] is List ||
                          (row['pulls'] is List && row['pulls'].isNotEmpty))
                        _Details([
                          if (row['attempts'] is List)
                            for (final a in row['attempts'])
                              Text(
                                '${a["set"]} 组 ${a["round"]} 轮 · ${a["hand"]} · 峰值 ${a["peakN"].round()} N${_limitResult(a)}${a["interrupted"] == true ? " · 中止" : ""}',
                              )
                          else if (row['task']['protocol'] == 'light' &&
                              row['task']['version'] == 2)
                            for (final p in row['pulls'])
                              Text(
                                '${p["hand"]} · ${p["grip"]} · 第 ${p["rep"]} 次 · ${p["meanN"].round()} N${_limitResult(p)}${p["interrupted"] == true ? " · 中止" : ""}',
                              )
                          else if (row['task']['evaluation'] is Map)
                            for (final p in row['pulls'])
                              Text(
                                '${p["hand"]} · 第 ${p["set"]} 组 ${p["rep"]} 次 · ${p["reason"]}\n平均 ${p["meanN"]?.round() ?? "—"} N · 稳态达标 ${_ratio(p["inBandRatio"])}',
                              )
                          else if (row['task']['alternating'] == true)
                            for (final p in row['pulls'])
                              Text(
                                '${p["hand"]} · 第 ${p["set"]} 组 ${p["rep"]} 次 · ${p["meanN"]?.round() ?? "—"} N · ${p["reason"]}',
                              )
                          else if (row['pulls'] is List &&
                              row['pulls'].isNotEmpty)
                            Text(
                              '逐次${row["task"]["protocol"] == "short" ? "峰值" : "平均力"}（N）  ${(row["pulls"] as List).map((p) => p is Map ? p["meanN"] : p).map((n) => n is num ? n.round() : "—").join(" · ")}',
                            ),
                        ]),
                    ],
                  ),
                ),
            ],
          );
        },
      ),
    ),
  );
}

String _referenceDescription(Map ref) {
  final label = switch (ref['kind']) {
    'weekPB' => '近 7 天 PB',
    'historyPB' => '历史 PB 回退',
    'manual' => '手动基准',
    'override' => '当次手动设置',
    _ => '模拟初值',
  };
  final date = DateTime.tryParse(ref['measuredAt'] ?? '');
  return '$label ${ref["forceN"]} N${date == null ? "" : " · ${_markDate(date)}"}';
}

String _limitResult(Map row) {
  if (row.containsKey('inBandRatio')) {
    return ' · 稳态达标 ${_ratio(row["inBandRatio"])}';
  }
  if (row['met'] case final bool met) {
    return ' · ${met ? "已达" : "未达"}下限 ${row["lowerN"].toStringAsFixed(1)} N';
  }
  if (row['aboveMs'] case final int ms) {
    return ms == 0 ? ' · 未超上限' : ' · 超上限 ${(ms / 1000).toStringAsFixed(1)} 秒';
  }
  return '';
}

String _ratio(Object? value) =>
    value is num ? '${(value * 100).toStringAsFixed(1)}%' : '—';

String _evaluationSummary(List pulls, String version) {
  int total(String key) =>
      pulls.fold<int>(0, (sum, p) => sum + (p[key] as int? ?? 0));
  String seconds(String key) => '${(total(key) / 1000).toStringAsFixed(1)} 秒';
  final valid = total('inBandMs') + total('belowMs') + total('aboveMs');
  return '实验协议 v$version · 稳态达标 ${_ratio(valid == 0 ? null : total("inBandMs") / valid)}\n'
      '达标 ${seconds("inBandMs")} · 偏低 ${seconds("belowMs")}\n'
      '偏高 ${seconds("aboveMs")} · 缺测 ${seconds("missingMs")}';
}

class ForceChart extends CustomPainter {
  ForceChart(
    this.values,
    this.target, {
    this.band,
    this.limit,
    this.slots = 160,
  });
  final ForceBand? band;
  final double? limit;
  final int slots;
  final List<double> values;
  final double target;
  @override
  void paint(Canvas canvas, Size size) {
    final maxY = math.max(
      limit != null
          ? limit! * 1.32
          : target > 0
          ? target / .72
          : 360.0,
      values.fold<double>(0, math.max) * 1.12,
    );
    final grid = Paint()..color = const Color(0x26ffffff);
    for (int i = 0; i <= 4; i++) {
      final y = size.height * i / 4;
      canvas.drawLine(Offset(0, y), Offset(size.width, y), grid);
    }
    if (band case final b?) {
      canvas.drawRect(
        Rect.fromLTRB(
          0,
          size.height * (1 - b.upper / maxY),
          size.width,
          size.height * (1 - b.lower / maxY),
        ),
        Paint()..color = const Color(0x42c2f68d),
      );
    }
    if (limit case final double n) {
      final y = size.height * (1 - n / maxY);
      canvas.drawLine(
        Offset(0, y),
        Offset(size.width, y),
        Paint()
          ..color = const Color(0xffffad84)
          ..strokeWidth = 1.5,
      );
    }
    if (target > 0) {
      final y = size.height * (1 - target / maxY);
      grid.color = const Color(0xffffc879);
      for (double x = 0; x < size.width; x += 9) {
        canvas.drawLine(
          Offset(x, y),
          Offset(math.min(size.width, x + 5), y),
          grid,
        );
      }
    }
    if (values.isEmpty) return;
    final path = Path();
    var last = Offset.zero;
    for (final (i, value) in values.indexed) {
      last = Offset(
        i / math.max(1, slots - 1) * size.width,
        size.height * (1 - (value / maxY).clamp(0, 1)),
      );
      if (i == 0) {
        path.moveTo(last.dx, last.dy);
      } else {
        path.lineTo(last.dx, last.dy);
      }
    }
    final area = Path.from(path)
      ..lineTo(last.dx, size.height)
      ..lineTo(0, size.height)
      ..close();
    canvas.drawPath(
      area,
      Paint()
        ..shader = const LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Color(0x6dc2f68d), Color(0x00c2f68d)],
        ).createShader(Offset.zero & size),
    );
    canvas.drawCircle(last, 4, Paint()..color = mint);
    canvas.drawPath(
      path,
      Paint()
        ..color = mint
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.5,
    );
  }

  @override
  bool shouldRepaint(ForceChart oldDelegate) => true;
}
