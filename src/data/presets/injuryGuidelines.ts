import type { InjuryRegion, InjurySeverity, JointStressTag } from '@/domain/schemas';

/**
 * Quy tắc chuyên môn bảo vệ khớp và khuyến cáo an toàn cho từng vùng cơ thể.
 */
export interface InjuryGuideline {
  region: InjuryRegion;
  nameVi: string;
  riskDescriptionVi: string;
  jointStressTags: readonly JointStressTag[];
  warmupSuggestionsVi: readonly string[];
  medicalSafetyNoteVi: string;
  safeAlternativeHintsVi: string;
}

/**
 * Danh sách đầy đủ 8 vùng cơ thể được hỗ trợ trong bộ lọc chấn thương.
 */
export const ALL_INJURY_REGIONS: readonly InjuryRegion[] = [
  'lower_back',
  'shoulder',
  'knee',
  'wrist',
  'elbow',
  'neck',
  'hip',
  'ankle',
];

/**
 * Nhãn tiếng Việt cho từng nhãn tải trọng khớp đặc thù (`JointStressTag`).
 */
export const JOINT_STRESS_TAG_LABELS_VI: Record<JointStressTag, string> = {
  shoulder_impingement: 'Chèn ép mỏm cùng vai',
  elbow_tendon: 'Căng gân khuỷu tay',
  wrist_extension: 'Duỗi gập cổ tay chịu lực',
  lumbar_shear: 'Lực cắt ngang cột sống thắt lưng',
  lumbar_flexion: 'Gập cột sống thắt lưng dưới tải',
  knee_shear: 'Áp lực trượt khớp gối',
  hip_flexion: 'Gập sâu khớp hông dưới tải',
  cervical_load: 'Áp lực đè lên đốt sống cổ',
};

/**
 * Mô tả ý nghĩa vận hành của từng mức độ chấn thương trong hệ thống lọc.
 */
export const SEVERITY_GUIDELINES_VI: Record<
  InjurySeverity,
  {
    labelVi: string;
    ruleSummaryVi: string;
    loadModifierHintVi: string;
  }
> = {
  mild: {
    labelVi: 'Nhẹ',
    ruleSummaryVi: 'Giữ bài tập nhưng gắn cờ Cần thận trọng và giảm tải còn 85%.',
    loadModifierHintVi: 'Tối đa 85% mức tạ thông thường',
  },
  moderate: {
    labelVi: 'Trung bình',
    ruleSummaryVi:
      'Loại bỏ bài chống chỉ định trực tiếp; giảm tải còn 75% với bài tác động khớp gián tiếp.',
    loadModifierHintVi: 'Loại bài trực tiếp / Tối đa 75% bài gián tiếp',
  },
  severe: {
    labelVi: 'Nặng',
    ruleSummaryVi: 'Loại bỏ hoàn toàn mọi bài tập chạm vùng đau hoặc có nhãn tải khớp liên quan.',
    loadModifierHintVi: 'Loại bỏ hoàn toàn (0% tải)',
  },
};

/**
 * Bộ quy tắc chi tiết cho 8 vùng chấn thương: mô tả rủi ro, nhãn tải khớp,
 * gợi ý khởi động bảo vệ khớp và lưu ý y khoa tiếng Việt.
 */
export const INJURY_GUIDELINES: Record<InjuryRegion, InjuryGuideline> = {
  lower_back: {
    region: 'lower_back',
    nameVi: 'Lưng dưới / Thắt lưng',
    riskDescriptionVi:
      'Chịu lực nén dọc trục và lực cắt ngang (lumbar shear) rất lớn khi gánh tạ, kéo tạ từ sàn hoặc gập cột sống dưới tải nặng, dễ làm bùng phát thoát vị đĩa đệm hoặc căng cơ dựng sống.',
    jointStressTags: ['lumbar_shear', 'lumbar_flexion'],
    warmupSuggestionsVi: [
      'Thực hiện chuỗi Cat-Cow (Mèo - Bò) 10–12 nhịp chậm để bôi trơn đốt sống thắt lưng.',
      'Kích hoạt cơ lõi sâu bằng Bird-Dog và Dead Bug (2 hiệp x 8 lần mỗi bên) trước khi đụng tạ.',
      'Kéo giãn nhẹ cơ gập hông và cơ mông để giảm lực kéo bù trừ lên thắt lưng.',
    ],
    medicalSafetyNoteVi:
      'Dừng tập ngay lập tức nếu xuất hiện cơn đau nhói lan xuống mông, đùi sau hoặc kèm cảm giác tê bì chân. Không tập các bài nén cột sống khi đang đau cấp tính.',
    safeAlternativeHintsVi:
      'Ưu tiên các bài có điểm tựa ngực/lưng (máy kéo có đệm ngực, đẩy ngực nằm ghế, bài tay/vai ngồi tựa lưng) thay cho Squat hay Deadlift tự do.',
  },
  shoulder: {
    region: 'shoulder',
    nameVi: 'Khớp vai',
    riskDescriptionVi:
      'Chuyển động đẩy qua đầu, dang tay quá sâu hoặc hạ tạ ngang vai dễ gây chèn ép chóp xoay (shoulder impingement) và viêm bao hoạt dịch khớp vai.',
    jointStressTags: ['shoulder_impingement'],
    warmupSuggestionsVi: [
      'Xoay khớp vai với dây kháng lực (Band Dislocations) 12–15 lần với biên độ không đau.',
      'Thực hiện Band External Rotation (xoay ngoài khớp vai) 2 hiệp x 12 lần mỗi tay để ổn định chóp xoay.',
      'Trượt xương bả vai áp tường (Wall Slides) 10 nhịp để mở rộng không gian dưới mỏm cùng vai.',
    ],
    medicalSafetyNoteVi:
      'Tránh cố đẩy qua điểm đau hoặc tiếng lục cục kèm đau nhói ở mặt trước/bên vai. Nếu đau kéo dài trên 7 ngày hoặc đau khi nâng tay sinh hoạt, hãy thăm khám chuyên khoa cơ xương khớp.',
    safeAlternativeHintsVi:
      'Ưu tiên các bài thân dưới, cơ lõi không tì tay, hoặc thu hẹp góc khuỷu tay 30–45° với tạ nhẹ khi chỉ đau mức nhẹ.',
  },
  knee: {
    region: 'knee',
    nameVi: 'Đầu gối',
    riskDescriptionVi:
      'Các bài gập gối sâu, đạp tạ nặng hoặc chùng chân chịu lực trượt trước-sau (knee shear) làm tăng áp lực lên gân bánh chè, sụn chêm và dây chằng chéo.',
    jointStressTags: ['knee_shear'],
    warmupSuggestionsVi: [
      'Đạp xe nhẹ không kháng lực 5 phút để tăng tuần hoàn dịch khớp gối.',
      'Thực hiện Terminal Knee Extensions (duỗi cuối tầm gối với dây kháng lực) 2 hiệp x 15 lần.',
      'Kích hoạt cơ mông nhỡ với Clamshell hoặc đi bộ ngang bằng dây miniband để giữ gối thẳng trục.',
    ],
    medicalSafetyNoteVi:
      'Ngưng ngay các bài gập gối nếu khớp gối bị sưng nóng, khóa khớp, mất vững hoặc đau nhói dưới xương bánh chè khi xuống tạ.',
    safeAlternativeHintsVi:
      'Tập trung vào nhóm thân trên và các bài thân dưới ít gập gối sâu như bài tập mông/đùi sau có kiểm soát khi bác sĩ cho phép.',
  },
  wrist: {
    region: 'wrist',
    nameVi: 'Cổ tay',
    riskDescriptionVi:
      'Tư thế ngửa cổ tay chịu nén khi đẩy tạ, chống tay xuống sàn hoặc gánh tạ trước gây quá tải gân gấp/duỗi cổ tay và hội chứng ống cổ tay.',
    jointStressTags: ['wrist_extension'],
    warmupSuggestionsVi: [
      'Xoay tròn cổ tay nhẹ nhàng theo hai chiều trong 30–45 giây.',
      'Kéo giãn nhẹ mặt trong và mặt ngoài cẳng tay (mỗi chiều giữ 20 giây, không ép quá đau).',
      'Khởi động cầm nắm nhẹ với thanh đòn rỗng hoặc tạ đơn rất nhẹ trước khi tăng tải.',
    ],
    medicalSafetyNoteVi:
      'Không bẻ gập cổ tay ra sau khi cầm tạ; luôn giữ cổ tay thẳng trục với cẳng tay. Nếu có tê ngón tay hoặc sưng nề khớp cổ tay, cần nghỉ tải hoàn toàn và kiểm tra y tế.',
    safeAlternativeHintsVi:
      'Ưu tiên dùng dây đeo cổ tay hỗ trợ khi đau nhẹ, dùng thanh EZ-Bar hoặc tay cầm trung lập (neutral grip) với máy/cáp thay cho thanh thẳng.',
  },
  elbow: {
    region: 'elbow',
    nameVi: 'Khuỷu tay',
    riskDescriptionVi:
      'Các bài duỗi tay sau qua đầu, cuốn tay trước nặng hoặc kéo/đẩy lặp lại nhiều lần dễ kích thích viêm gân lồi cầu ngoài/trong (Tennis/Golfer elbow).',
    jointStressTags: ['elbow_tendon'],
    warmupSuggestionsVi: [
      'Cuốn và duỗi cẳng tay không tạ hoặc với dây kháng lực siêu nhẹ 15–20 lần để làm ấm gân.',
      'Xoa bóp thả lỏng nhẹ nhóm cơ cẳng tay trước và sau khoảng 60 giây mỗi bên.',
      'Thực hiện 1–2 hiệp khởi động tăng dần tải chậm (tempo 3-1-1) trước hiệp chính.',
    ],
    medicalSafetyNoteVi:
      'Tránh khóa khớp khuỷu tay đột ngột ở cuối nhịp đẩy và không giật tạ khi cuốn tay. Nếu đau buốt tại điểm bám gân khi nắm đồ vật hàng ngày, hãy ngưng bài tay liên quan.',
    safeAlternativeHintsVi:
      'Duy trì bài thân dưới, bài cơ lõi không gập duỗi khuỷu chịu lực hoặc giảm tốc độ thực hiện (không khóa khớp).',
  },
  neck: {
    region: 'neck',
    nameVi: 'Cổ / Gáy',
    riskDescriptionVi:
      'Các bài đặt tải trực tiếp lên cầu vai/gáy, gập cổ khi tập bụng hoặc nhún vai nặng gây co cứng cơ thang trên và chèn ép rễ thần kinh đốt sống cổ.',
    jointStressTags: ['cervical_load'],
    warmupSuggestionsVi: [
      'Thực hiện Chin Tucks (thu nhẹ cằm về sau) 10 lần để căn chỉnh trục cột sống cổ.',
      'Nghiêng và xoay cổ chậm rãi trong biên độ thoải mái, tuyệt đối không xoay vòng tròn ngửa cổ quá mức.',
      'Hạ vai xuống xa tai kết hợp hít thở sâu 5 nhịp để thả lỏng cầu vai trên.',
    ],
    medicalSafetyNoteVi:
      'Dừng ngay nếu thấy đau lan lên đầu, hoa mắt, chóng mặt hoặc tê lan xuống cánh tay/ngón tay. Tuyệt đối không dùng đầu để đẩy lấy đà khi tập.',
    safeAlternativeHintsVi:
      'Tránh đặt thanh đòn sau gáy hoặc nhún cầu vai nặng; ưu tiên các bài ngồi/nằm có tựa đầu hoặc thân dưới bằng máy đạp/chân cô lập.',
  },
  hip: {
    region: 'hip',
    nameVi: 'Khớp hông',
    riskDescriptionVi:
      'Biên độ gập hông sâu (hip flexion) khi Squat hoặc gập người kéo tạ nặng có thể gây chèn ép khớp háng (FAI) và căng gân cơ gập hông.',
    jointStressTags: ['hip_flexion'],
    warmupSuggestionsVi: [
      'Thực hiện 90/90 Hip Switches (xoay trong/ngoài khớp hông trên sàn) 8–10 lần mỗi bên.',
      'Kéo giãn cơ gập hông tư thế quỳ 1 gối (Half-Kneeling Hip Flexor Stretch) 30 giây mỗi bên.',
      'Kích hoạt cơ mông bằng Glute Bridge không tạ 2 hiệp x 12 nhịp.',
    ],
    medicalSafetyNoteVi:
      'Không ép xuống sâu hơn ngưỡng hông bắt đầu bị kẹt hoặc đau nhói ở vùng bẹn. Nếu cảm thấy tiếng bật khớp kèm đau sâu trong háng, cần ngưng tập bài gập hông.',
    safeAlternativeHintsVi:
      'Chuyển sang các bài cô lập gối/bắp chân không gập hông sâu hoặc tập toàn bộ nhóm thân trên.',
  },
  ankle: {
    region: 'ankle',
    nameVi: 'Cổ chân',
    riskDescriptionVi:
      'Thiếu độ linh hoạt gập mu bàn chân hoặc dây chằng cổ chân yếu khi đứng gánh tạ, chùng chân và nhón bắp chân dễ dẫn đến lật cổ chân hoặc viêm gân Achilles.',
    jointStressTags: [],
    warmupSuggestionsVi: [
      'Thực hiện Ankle Dorsiflexion Rocks (đẩy gối qua mũi chân sát tường) 12 lần mỗi bên.',
      'Xoay khớp cổ chân chậm rãi theo hai hướng và viết bảng chữ cái bằng mũi chân.',
      'Đi bộ bằng gót và mũi chân nhẹ nhàng 60 giây trước khi vào bài đứng.',
    ],
    medicalSafetyNoteVi:
      'Không đứng chịu tải nặng trên cổ chân đang sưng, bầm tím hoặc còn cảm giác lỏng khớp sau bong gân. Hãy ưu tiên tập ngồi hoặc nằm cho đến khi cổ chân vững hoàn toàn.',
    safeAlternativeHintsVi:
      'Thay các bài đứng gánh tạ/chùng chân bằng bài ngồi trên máy (Seated Leg Curl, Leg Extension nhẹ nếu gối ổn) và toàn bộ bài thân trên ngồi/nằm.',
  },
};
