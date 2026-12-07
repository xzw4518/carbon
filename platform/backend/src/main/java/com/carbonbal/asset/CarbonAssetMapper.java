package com.carbonbal.asset;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface CarbonAssetMapper extends BaseMapper<CarbonAsset> {
    @Select("select * from carbon_asset where org_id = #{orgId} and id = #{id} for update")
    CarbonAsset lockForUpdate(@Param("orgId") Long orgId, @Param("id") Long id);
}
