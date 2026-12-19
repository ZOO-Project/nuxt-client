<template>
  <q-footer bordered class="bg-white text-grey-9 q-py-xs q-px-sm" itemscope itemtype="https://schema.org/SoftwareApplication">
    <div class="row justify-center q-gutter-lg">
      <div class="col-auto">
        <NuxtLink to="http://zoo-project.org/" itemprop="url" style="text-decoration: none;" :data-help="t('Open the ZOO-Project website.')"><span itemprop="name">ZOO-Project</span></NuxtLink>
        <meta itemprop="applicationCategory" content="WebService" />
      </div>
      <!-- /TODO: Add configurable and dynamic links to the footer -->
    </div>
  </q-footer>

</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>