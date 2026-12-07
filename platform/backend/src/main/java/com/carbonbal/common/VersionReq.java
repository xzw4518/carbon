package com.carbonbal.common;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;

public record VersionReq(
        @NotNull(message = "版本号必填") @PositiveOrZero(message = "版本号不能为负") Integer version) {}
