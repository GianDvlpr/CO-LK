"use client";

import { Tooltip } from "antd";

type ModuleHeadingIntroProps = {
  title: string;
  eyebrow: string;
  description: string;
  color?: string;
};

export function ModuleHeadingIntro({ title, eyebrow, description }: ModuleHeadingIntroProps) {
  return (
    <div className="module-heading-intro">
      <span className="module-eyebrow">{eyebrow}</span>
      <div className="module-title-row">
        <h1>{title}</h1>
      </div>
      <Tooltip title={description} placement="bottomLeft">
        <p className="module-description" tabIndex={0}>
          {description}
        </p>
      </Tooltip>
    </div>
  );
}
