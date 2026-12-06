import React from "react";
import type { Scene, TemplateId } from "../schema/project";
import { ComparisonTemplate } from "./ComparisonTemplate";
import { InfographicTemplate } from "./InfographicTemplate";
import { ProcessTemplate } from "./ProcessTemplate";
import { SectionTemplate } from "./SectionTemplate";
import { SummaryTemplate } from "./SummaryTemplate";
import { TextImageTemplate } from "./TextImageTemplate";
import { TitleTemplate } from "./TitleTemplate";
import { WarningTemplate } from "./WarningTemplate";

export interface TemplateDefinition {
  id: TemplateId;
  name: string;
  description: string;
  defaultDurationFrames: number;
  component: React.FC<{ scene: Scene }>;
}

export const TEMPLATE_REGISTRY: Record<TemplateId, TemplateDefinition> = {
  Title: {
    id: "Title",
    name: "Tiêu đề bài giảng",
    description: "Cảnh mở đầu với badge, tiêu đề lớn và phụ đề.",
    defaultDurationFrames: 120,
    component: TitleTemplate,
  },
  Section: {
    id: "Section",
    name: "Chuyển mục",
    description: "Cảnh chia chương hoặc chuyển sang phần kiến thức mới.",
    defaultDurationFrames: 90,
    component: SectionTemplate,
  },
  TextImage: {
    id: "TextImage",
    name: "Nội dung & Minh họa",
    description: "Bố cục 2 cột: thẻ nội dung bên trái và hình minh họa bên phải.",
    defaultDurationFrames: 180,
    component: TextImageTemplate,
  },
  Process: {
    id: "Process",
    name: "Quy trình các bước",
    description: "Hiển thị quy trình y khoa hoặc sơ cứu theo từng bước đánh số.",
    defaultDurationFrames: 210,
    component: ProcessTemplate,
  },
  Comparison: {
    id: "Comparison",
    name: "So sánh 2 cột",
    description: "So sánh đối chiếu 2 nhóm thông tin hoặc đúng/sai.",
    defaultDurationFrames: 180,
    component: ComparisonTemplate,
  },
  Infographic: {
    id: "Infographic",
    name: "Số liệu Infographic",
    description: "Trình bày các chỉ số, tỷ lệ nổi bật dạng thẻ thống kê.",
    defaultDurationFrames: 150,
    component: InfographicTemplate,
  },
  Warning: {
    id: "Warning",
    name: "Cảnh báo y khoa",
    description: "Nhấn mạnh chống chỉ định, dấu hiệu nguy hiểm hoặc lưu ý an toàn.",
    defaultDurationFrames: 150,
    component: WarningTemplate,
  },
  Summary: {
    id: "Summary",
    name: "Tổng kết bài học",
    description: "Tóm tắt các điểm cốt lõi cần ghi nhớ ở cuối bài.",
    defaultDurationFrames: 150,
    component: SummaryTemplate,
  },
};

export function renderSceneWithTemplate(scene: Scene): React.ReactNode {
  const entry = TEMPLATE_REGISTRY[scene.templateId] ?? TEMPLATE_REGISTRY.TextImage;
  return React.createElement(entry.component, { scene });
}
