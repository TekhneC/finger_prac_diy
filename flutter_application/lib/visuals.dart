part of 'training_app.dart';

const teal = Color(0xff106956),
    muted = Color(0xff596e68),
    line = Color(0xffe6ebe8);
const paper = CupertinoColors.white;
const caption = TextStyle(fontSize: 13, color: muted, height: 1.35);
const heading = TextStyle(
  fontSize: 19,
  fontWeight: FontWeight.w700,
  color: ink,
);
const fieldBox = BoxDecoration(
  color: mist,
  borderRadius: BorderRadius.all(Radius.circular(12)),
);
const surface = BoxDecoration(
  color: paper,
  borderRadius: BorderRadius.all(Radius.circular(20)),
  boxShadow: [
    BoxShadow(color: Color(0x080d3929), blurRadius: 12, offset: Offset(0, 4)),
  ],
);

// Layered ridges are drawn at device resolution, behind the title only.
class _Ridge extends CustomPainter {
  const _Ridge();
  @override
  void paint(Canvas c, Size size) {
    c.save();
    c.clipRect(Offset.zero & size);
    c.scale(size.width / 390, size.height / 194);
    final brush = Paint();
    c.drawRect(
      const Rect.fromLTWH(0, 0, 390, 194),
      brush
        ..shader = const LinearGradient(
          colors: [Color(0xff082e2b), Color(0xff10564b), Color(0xff40957a)],
        ).createShader(const Rect.fromLTWH(0, 0, 390, 194)),
    );
    brush.shader = null;
    c.drawCircle(
      const Offset(272, 77),
      25,
      brush..color = const Color(0xffe0f6a8),
    );
    void ridge(int color, List<double> xy) {
      final path = Path()..moveTo(xy[0], xy[1]);
      for (var i = 2; i < xy.length; i += 2) {
        path.lineTo(xy[i], xy[i + 1]);
      }
      path
        ..lineTo(xy[xy.length - 2], 194)
        ..lineTo(xy.first, 194)
        ..close();
      c.drawPath(path, brush..color = Color(color));
    }

    ridge(0xff76b39a, [
      120,
      151,
      212,
      93,
      219,
      95,
      244,
      76,
      253,
      79,
      264,
      70,
      275,
      89,
      287,
      91,
      304,
      111,
      343,
      71,
      351,
      75,
      373,
      55,
      390,
      68,
    ]);
    ridge(0xff448e7c, [
      163,
      154,
      224,
      111,
      245,
      107,
      260,
      91,
      264,
      70,
      270,
      96,
      276,
      99,
      285,
      114,
      324,
      135,
      365,
      91,
      390,
      84,
    ]);
    ridge(0xff256c5e, [
      60,
      164,
      183,
      114,
      203,
      116,
      223,
      100,
      231,
      104,
      249,
      94,
      263,
      109,
      279,
      116,
      301,
      99,
      313,
      101,
      334,
      79,
      346,
      64,
      357,
      78,
      369,
      83,
      390,
      110,
    ]);
    ridge(0xff195348, [
      246,
      149,
      291,
      115,
      311,
      107,
      334,
      85,
      346,
      64,
      342,
      87,
      349,
      103,
      369,
      125,
      390,
      130,
    ]);
    ridge(0xff0c413a, [
      0,
      124,
      112,
      129,
      176,
      114,
      209,
      125,
      222,
      122,
      249,
      135,
      283,
      129,
      302,
      133,
      342,
      108,
      360,
      105,
      390,
      78,
    ]);
    c.drawRect(
      const Rect.fromLTWH(0, 0, 390, 194),
      brush
        ..shader = const LinearGradient(
          colors: [Color(0xff092f2d), Color(0xee0b3934), Color(0x000b3934)],
          stops: [0, .38, .76],
        ).createShader(const Rect.fromLTWH(0, 0, 390, 194)),
    );
    c.restore();
  }

  @override
  bool shouldRepaint(_Ridge old) => false;
}

class _Masthead extends StatelessWidget {
  const _Masthead(this.controls, this.status, this.openDevice);
  final String status;
  final VoidCallback openDevice;
  final Widget controls;
  @override
  Widget build(BuildContext context) {
    final small = MediaQuery.sizeOf(context).height < 710;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: CustomPaint(
        painter: const _Ridge(),
        child: SafeArea(
          bottom: false,
          child: Padding(
            padding: EdgeInsets.fromLTRB(18, 0, 18, small ? 8 : 16),
            child: Column(
              children: [
                Row(
                  children: [
                    const Icon(
                      CupertinoIcons.triangle_fill,
                      color: mint,
                      size: 16,
                    ),
                    const SizedBox(width: 6),
                    const Expanded(
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerLeft,
                        child: Text(
                          'CrimpQuest',
                          style: TextStyle(
                            color: paper,
                            fontSize: 17,
                            fontWeight: FontWeight.w700,
                            letterSpacing: -.45,
                          ),
                        ),
                      ),
                    ),
                    CupertinoButton(
                      minimumSize: const Size(44, 34),
                      padding: const EdgeInsets.symmetric(horizontal: 6),
                      onPressed: openDevice,
                      child: Text(
                        '设备 · $status',
                        style: const TextStyle(color: mint, fontSize: 13),
                      ),
                    ),
                    CupertinoButton(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 6,
                      ),
                      color: const Color(0x99082e2b),
                      borderRadius: BorderRadius.circular(22),
                      minimumSize: const Size(44, 34),
                      onPressed: () =>
                          Navigator.of(context)
                              .push(SessionRoute(const TrainingHistory())),
                      child: const Row(
                        children: [
                          Icon(CupertinoIcons.clock, color: paper, size: 18),
                          SizedBox(width: 5),
                          Text(
                            '记录',
                            style: TextStyle(
                              color: paper,
                              fontSize: 15,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                Align(
                  alignment: Alignment.centerLeft,
                  child: Text(
                    '测试与训练',
                    style: TextStyle(
                      fontSize: small ? 24 : 31,
                      color: paper,
                      fontWeight: FontWeight.w700,
                      letterSpacing: .3,
                    ),
                  ),
                ),
                SizedBox(height: small ? 6 : 17),
                controls,
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _ProjectMark extends StatelessWidget {
  const _ProjectMark(this.project, {this.size = 42});
  final Project project;
  final double size;
  @override
  Widget build(BuildContext context) {
    final (fg, bg) = switch (project) {
      Project.mvc || Project.f80 => (teal, const Color(0xffdef3e8)),
      Project.hold ||
      Project.f60 => (const Color(0xff405f9a), const Color(0xffe5edfc)),
      Project.short => (const Color(0xffa94b24), const Color(0xffffebdf)),
      Project.light => (const Color(0xff537428), const Color(0xffeaf3d5)),
      _ => (const Color(0xff7a519e), const Color(0xfff2e9fc)),
    };
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(size * .32),
      ),
      alignment: Alignment.center,
      child: project == Project.f80 || project == Project.f60
          ? Text(
              '${(project == Project.f80 ? IntervalProtocol.f80 : IntervalProtocol.f60).targetPct}%',
              style: TextStyle(
                color: fg,
                fontSize: size * .34,
                fontWeight: FontWeight.w800,
                letterSpacing: -.6,
              ),
            )
          : Icon(project.icon, color: fg, size: size * .53),
    );
  }
}

class _Badge extends StatelessWidget {
  const _Badge(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
    decoration: BoxDecoration(
      color: const Color(0xffe2eee7),
      borderRadius: BorderRadius.circular(9),
    ),
    child: Text(
      text,
      style: const TextStyle(
        color: teal,
        fontSize: 12,
        fontWeight: FontWeight.w600,
      ),
    ),
  );
}

class _Summary extends StatelessWidget {
  const _Summary(this.project, this.text);
  final Project project;
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 14),
    child: Row(
      children: [
        _ProjectMark(project, size: 46),
        const SizedBox(width: 12),
        Expanded(child: Text(text, style: heading)),
      ],
    ),
  );
}

class _Details extends StatefulWidget {
  const _Details(this.rows);
  final List<Widget> rows;
  @override
  State<_Details> createState() => _DetailsState();
}

class _DetailsState extends State<_Details> {
  bool expanded = false;
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      CupertinoButton(
        padding: EdgeInsets.zero,
        onPressed: () => setState(() => expanded = !expanded),
        child: Row(
          children: [
            Text(
              expanded ? '收起明细' : '逐次明细',
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
            ),
            const Spacer(),
            Icon(
              expanded
                  ? CupertinoIcons.chevron_up
                  : CupertinoIcons.chevron_down,
              size: 15,
            ),
          ],
        ),
      ),
      if (expanded)
        for (final row in widget.rows)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(vertical: 9),
            decoration: const BoxDecoration(
              border: Border(top: BorderSide(color: line)),
            ),
            child: DefaultTextStyle.merge(style: caption, child: row),
          ),
    ],
  );
}

class _ResultLine extends StatelessWidget {
  const _ResultLine(this.value);
  final String value;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 14),
    decoration: const BoxDecoration(
      color: paper,
      border: Border(bottom: BorderSide(color: line)),
    ),
    child: Text(value, style: const TextStyle(fontSize: 14, color: ink)),
  );
}

class _Countdown extends CustomPainter {
  const _Countdown(this.progress);
  final double progress;
  @override
  void paint(Canvas canvas, Size size) {
    final bounds = (Offset.zero & size).deflate(4);
    final brush = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 6
      ..strokeCap = StrokeCap.round
      ..color = const Color(0x30ffffff);
    canvas.drawOval(bounds, brush);
    canvas.drawArc(
      bounds,
      -math.pi / 2,
      2 * math.pi * progress,
      false,
      brush..color = mint,
    );
  }

  @override
  bool shouldRepaint(_Countdown old) => old.progress != progress;
}

class _LiveMetrics extends StatelessWidget {
  const _LiveMetrics(this.s, this.force);
  final IntervalSession s;
  final double force;
  @override
  Widget build(BuildContext context) {
    final seconds = (s.remainingMs / 1000).ceil();
    final pretty = seconds < 60
        ? '$seconds 秒'
        : '${seconds ~/ 60}:${(seconds % 60).toString().padLeft(2, "0")}';
    return Row(
      children: [
        Expanded(
          flex: 3,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                '实时拉力',
                style: TextStyle(color: Color(0xffc4dad1), fontSize: 14),
              ),
              FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  '${force.round()} N',
                  style: const TextStyle(
                    fontSize: 46,
                    fontWeight: FontWeight.w700,
                    color: paper,
                    fontFeatures: [FontFeature.tabularFigures()],
                  ),
                ),
              ),
              Text(
                '目标 ${s.targetN.round()} N',
                style: const TextStyle(
                  color: Color(0xffffd18c),
                  fontWeight: FontWeight.w600,
                ),
              ),
              if (s.activeBand case final b?)
                Text(
                  '${b.range} · ${s.now - s.phaseStart < s.task.rules.rampMs ? "起力" : switch (b.classify(force)) {
                          "below" => "偏低",
                          "above" => "偏高",
                          _ => "达标",
                        }}',
                  style: const TextStyle(color: mint, fontSize: 13),
                ),
              if (s.floorN != null)
                Text(
                  '掉力提醒线 ${s.floorN!.round()} N',
                  style: const TextStyle(
                    color: Color(0xffc4dad1),
                    fontSize: 13,
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(width: 8),
        Flexible(
          flex: 2,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 136),
            child: AspectRatio(
              aspectRatio: 1,
              child: CustomPaint(
                painter: _Countdown(
                  s.duration > 0
                      ? (s.remainingMs / s.duration).clamp(0.0, 1.0)
                      : 0.0,
                ),
                child: Center(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        pretty,
                        style: const TextStyle(
                          fontSize: 32,
                          fontWeight: FontWeight.bold,
                          color: paper,
                          fontFeatures: [FontFeature.tabularFigures()],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _LightField extends StatelessWidget {
  const _LightField({
    required this.side,
    required this.controller,
    required this.value,
    required this.source,
    required this.onChanged,
  });
  final String side;
  final TextEditingController controller;
  final double? value;
  final String source;
  final VoidCallback onChanged;
  @override
  Widget build(BuildContext context) {
    final invalid = controller.text.trim().isNotEmpty && value == null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          side,
          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
        ),
        Text(source, style: caption),
        const SizedBox(height: 7),
        CupertinoTextField(
          key: ValueKey(side),
          controller: controller,
          decoration: fieldBox,
          padding: const EdgeInsets.fromLTRB(12, 12, 4, 12),
          suffix: const Padding(
            padding: EdgeInsets.only(right: 12),
            child: Text(
              'N',
              style: TextStyle(
                fontSize: 15,
                color: muted,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
          style: const TextStyle(
            color: ink,
            fontSize: 22,
            fontWeight: FontWeight.w600,
            fontFeatures: [FontFeature.tabularFigures()],
          ),
          placeholder: '—',
          placeholderStyle: const TextStyle(
            color: Color(0xff899993),
            fontSize: 22,
          ),
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          onTapOutside: (_) => FocusScope.of(context).unfocus(),
          onChanged: (_) => onChanged(),
        ),
        const SizedBox(height: 8),
        Text(
          invalid
              ? '请输入正数或留空'
              : value == null
              ? '按体感轻拉'
              : '参考约 ${OneSidedRules.reference(value!).toStringAsFixed(1)} N',
          style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w500,
            color: invalid
                ? CupertinoColors.systemRed
                : value == null
                ? muted
                : teal,
          ),
        ),
      ],
    );
  }
}
