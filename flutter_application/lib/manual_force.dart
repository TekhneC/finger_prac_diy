part of 'training_app.dart';

// Session-only test mode. Never substitute simulated readings for BLE.
final _manualEnabled = ValueNotifier<bool>(false);

class _ManualForceBar extends StatefulWidget {
  const _ManualForceBar(this.value, this.changed);
  final double value;
  final ValueChanged<double> changed;
  @override
  State<_ManualForceBar> createState() => _ManualForceBarState();
}

class _ManualForceBarState extends State<_ManualForceBar> {
  static final events = const EventChannel('crimpquest/volume')
      .receiveBroadcastStream();
  StreamSubscription<dynamic>? subscription;
  late double current = widget.value;
  bool unavailable = false;

  @override
  void initState() {
    super.initState();
    if (!Platform.isIOS) return;
    subscription = events.listen(
      (direction) {
        if (!mounted ||
            ModalRoute.of(context)?.isCurrent != true ||
            WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed) {
          return;
        }
        if (direction is int) change(current + direction * 25);
      },
      onError: (Object error) {
        if (mounted) setState(() => unavailable = true);
      },
    );
  }

  void change(double n) {
    current = n.clamp(0.0, 500.0).roundToDouble();
    widget.changed(current);
  }

  @override
  void dispose() {
    subscription?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 14),
    color: paper,
    child: Column(
      children: [
        if (unavailable) const Text('无法读取音量，请用滑杆调力', style: caption),
        Row(
          children: [
            SizedBox(
              width: 62,
              child: Text(
                '${widget.value.round()} N',
                style: const TextStyle(
                  color: teal,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            Expanded(
              child: CupertinoSlider(
                value: widget.value,
                max: 500,
                onChanged: change,
              ),
            ),
            CupertinoButton(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              onPressed: () => change(0),
              child: const Text('卸力'),
            ),
          ],
        ),
      ],
    ),
  );
}
